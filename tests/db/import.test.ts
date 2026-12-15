// 驗收 2-3～2-8、2-10：以虛構測試路網驗證冪等匯入規則（交易內執行後回復）。
import type pg from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { runImport, UnresolvedCandidatesError } from "../../scripts/import/apply.mts";
import type { NormalizedSnapshotInput } from "../../scripts/import/model.mts";
import { collectQuality } from "../../scripts/import/report.mts";
import {
  fictionalSnapshot,
  MERGE_A03_B02,
  TEST_SOURCE,
  TEST_SOURCE_LOW,
  TEST_SYSTEM,
  TEST_SYSTEM_2,
} from "../fixtures/fictional-network.mts";
import { closeClient, insertTestFixtures, withRollback } from "./helpers.mts";

afterAll(closeClient);

const decisions = MERGE_A03_B02;

async function stationByExt(c: pg.ClientBase, ext: string, source = TEST_SOURCE) {
  const { rows } = await c.query<{ id: string; code: string; name_zh: string; confidence: string }>(
    `select s.id, s.code, s.name_zh, s.confidence from ops.source_records sr
       join ops.data_sources d on d.id = sr.source_id
       join rail.stations s on s.id = sr.entity_id
      where d.code = $1 and sr.entity_type = 'station' and sr.external_id = $2`,
    [source, ext],
  );
  return rows[0];
}

const count = async (c: pg.ClientBase, sql: string, params: unknown[] = []) =>
  Number((await c.query(sql, params)).rows[0].count);

function modified(fn: (s: Required<NormalizedSnapshotInput>) => void): NormalizedSnapshotInput {
  const snap = structuredClone(fictionalSnapshot()) as Required<NormalizedSnapshotInput>;
  fn(snap);
  return snap;
}

describe("2-3 冪等：同一份快照重跑", () => {
  it("第一次新增、第二次「新增 0、變更 0」", async () => {
    await withRollback(async (c) => {
      await insertTestFixtures(c);
      const first = await runImport(c, fictionalSnapshot(), {
        decisions,
        requireResolvedCandidates: true,
      });
      // 6 站（A03＋B02 合併）、2 線、2 組站序、5 路段
      expect(first.stats.inserted).toBe(6 + 2 + 2 + 5);
      expect(first.stats.updated).toBe(0);

      const second = await runImport(c, fictionalSnapshot(), {
        decisions,
        requireResolvedCandidates: true,
      });
      expect(second.stats).toMatchObject({ inserted: 0, updated: 0, pending: 0, missing: 0 });
      expect(second.stats.unchanged).toBeGreaterThan(0);
      expect(second.revisions).toEqual([]);
      expect(second.snapshotHash).toBe(first.snapshotHash);

      const runs = await c.query(`select status, stats from ops.import_runs order by started_at`);
      expect(runs.rows.map((r) => r.status)).toEqual(["succeeded", "succeeded"]);
    });
  });
});

describe("2-4 可信度與來源追溯", () => {
  it("每筆車站、站址、路段都有 confidence，且可由 source_records 追溯", async () => {
    await withRollback(async (c) => {
      await insertTestFixtures(c);
      await runImport(c, fictionalSnapshot(), { decisions });
      for (const [table, type] of [
        ["rail.stations", "station"],
        ["rail.station_sites", "station_site"],
        ["rail.segments", "segment"],
      ] as const) {
        expect(await count(c, `select count(*) from ${table} where confidence is null`)).toBe(0);
        const untraced = await count(
          c,
          `select count(*) from ${table} e
            where not exists (select 1 from ops.source_records sr where sr.entity_type = $1 and sr.entity_id = e.id)`,
          [type],
        );
        expect(untraced, table).toBe(0);
      }
    });
  });
});

describe("2-5 同系統轉乘站（BR-22）", () => {
  it("未審核的同名候選：正式匯入被拒絕", async () => {
    await withRollback(async (c) => {
      await insertTestFixtures(c);
      await expect(
        runImport(c, fictionalSnapshot(), { requireResolvedCandidates: true }),
      ).rejects.toBeInstanceOf(UnresolvedCandidatesError);
    });
  });

  it("預覽（未要求審核）時列出候選，且不自動合併", async () => {
    await withRollback(async (c) => {
      await insertTestFixtures(c);
      const result = await runImport(c, fictionalSnapshot());
      expect(result.candidates).toEqual([
        expect.objectContaining({ externalIds: ["A03", "B02"], resolved: false }),
      ]);
      expect((await stationByExt(c, "A03")).id).not.toBe((await stationByExt(c, "B02")).id);
    });
  });

  it("審核合併後只有一筆車站身分，同時屬於兩條路線", async () => {
    await withRollback(async (c) => {
      await insertTestFixtures(c);
      await runImport(c, fictionalSnapshot(), { decisions, requireResolvedCandidates: true });
      const a03 = await stationByExt(c, "A03");
      const b02 = await stationByExt(c, "B02");
      expect(a03.id).toBe(b02.id);
      expect(a03.code).toBe("test-metro-a03");
      expect(
        await count(c, `select count(*) from rail.stations where name_zh = '虛構轉乘站'`),
      ).toBe(1);
      expect(
        await count(
          c,
          `select count(distinct line_id) from rail.line_stations where station_id = $1`,
          [a03.id],
        ),
      ).toBe(2);
    });
  });

  it("審核為維持分開時，兩個車站身分", async () => {
    await withRollback(async (c) => {
      await insertTestFixtures(c);
      await runImport(c, fictionalSnapshot(), {
        decisions: { system: TEST_SYSTEM, merge: [], keepSeparate: [["A03", "B02"]] },
        requireResolvedCandidates: true,
      });
      expect(
        await count(c, `select count(*) from rail.stations where name_zh = '虛構轉乘站'`),
      ).toBe(2);
    });
  });
});

describe("2-6 跨系統同名站（BR-20、BR-21）", () => {
  it("不同系統各自獨立，可歸入同一群組", async () => {
    await withRollback(async (c) => {
      await insertTestFixtures(c);
      await runImport(c, fictionalSnapshot(), { decisions });
      await runImport(c, {
        sourceCode: TEST_SOURCE,
        systemCode: TEST_SYSTEM_2,
        stations: [
          { externalId: "R01", nameZh: "虛構轉乘站", position: { lon: 121.0202, lat: 24.0 } },
        ],
      });
      const ids = await c.query<{ id: string }>(
        `select id from rail.stations where name_zh = '虛構轉乘站'`,
      );
      expect(ids.rows).toHaveLength(2);
      const group = await c.query<{ id: string }>(
        `insert into rail.station_groups (code, name_zh) values ('test-group', '虛構轉乘群組') returning id`,
      );
      await c.query(`update rail.stations set group_id = $1 where name_zh = '虛構轉乘站'`, [
        group.rows[0].id,
      ]);
      expect(
        await count(c, `select count(distinct system_id) from rail.stations where group_id = $1`, [
          group.rows[0].id,
        ]),
      ).toBe(2);
    });
  });
});

describe("2-6 同一來源下不同系統使用相同外部代碼（D-51）", () => {
  // 例：osm 來源的台中綠線 g 與台北捷運松山新店線 g；高雄捷運 R10 與台北捷運 R10
  const otherSystemSnapshot = (): NormalizedSnapshotInput => ({
    sourceCode: TEST_SOURCE,
    systemCode: TEST_SYSTEM_2,
    stations: [
      { externalId: "A01", nameZh: "虛構鐵路甲站", position: { lon: 121.1, lat: 24.1 } },
      { externalId: "A02", nameZh: "虛構鐵路乙站", position: { lon: 121.11, lat: 24.1 } },
    ],
    lines: [{ externalId: "LA", nameZh: "虛構鐵路 A 線" }],
    lineStations: [
      { lineExternalId: "LA", seq: 1, stationExternalId: "A01" },
      { lineExternalId: "LA", seq: 2, stationExternalId: "A02" },
    ],
  });

  it("另一系統的同代碼車站與路線各自新增，不改動既有系統", async () => {
    await withRollback(async (c) => {
      await insertTestFixtures(c);
      await runImport(c, fictionalSnapshot(), { decisions });

      const other = await runImport(c, otherSystemSnapshot());
      // 2 站、1 線、1 組站序、1 路段，全部是新增
      expect(other.stats).toMatchObject({ inserted: 5, updated: 0, pending: 0, missing: 0 });

      const names = await c.query<{ system: string; station: string; line: string }>(
        `select sy.code as system, st.name_zh as station, l.name_zh as line
           from rail.systems sy
           join rail.stations st on st.system_id = sy.id and st.code = sy.code || '-a01'
           join rail.lines l on l.system_id = sy.id and l.code = 'la'
          where sy.code in ($1, $2) order by sy.code`,
        [TEST_SYSTEM, TEST_SYSTEM_2],
      );
      expect(names.rows).toEqual(
        [
          { system: TEST_SYSTEM, station: "虛構甲站", line: "虛構 A 線" },
          { system: TEST_SYSTEM_2, station: "虛構鐵路甲站", line: "虛構鐵路 A 線" },
        ].sort((a, b) => a.system.localeCompare(b.system)),
      );
      expect(
        await count(
          c,
          `select count(*) from ops.source_records where entity_type = 'station' and external_id = 'A01'`,
        ),
      ).toBe(2);
    });
  });

  it("兩個系統輪流重跑都是 0 新增、0 變更、0 消失", async () => {
    await withRollback(async (c) => {
      await insertTestFixtures(c);
      await runImport(c, fictionalSnapshot(), { decisions });
      await runImport(c, otherSystemSnapshot());
      const again1 = await runImport(c, fictionalSnapshot(), { decisions });
      const again2 = await runImport(c, otherSystemSnapshot());
      for (const r of [again1, again2]) {
        expect(r.stats).toMatchObject({ inserted: 0, updated: 0, pending: 0, missing: 0 });
      }
    });
  });

  it("來源紀錄必須帶系統（業者除外）", async () => {
    await withRollback(async (c) => {
      await insertTestFixtures(c);
      await c.query("savepoint no_system");
      await expect(
        c.query(
          `insert into ops.source_records (source_id, entity_type, external_id, payload, payload_hash)
           select id, 'station', 'Z01', '{}', repeat('0', 64) from ops.data_sources where code = $1`,
          [TEST_SOURCE],
        ),
      ).rejects.toThrow(/source_records_system_required/);
      await c.query("rollback to savepoint no_system");
    });
  });
});

describe("2-7 來源改名", () => {
  it("舊名進入 station_aliases，code 不變，修訂待審", async () => {
    await withRollback(async (c) => {
      await insertTestFixtures(c);
      await runImport(c, fictionalSnapshot(), { decisions });
      const before = await stationByExt(c, "A01");
      const result = await runImport(
        c,
        modified((s) => {
          s.stations[0].nameZh = "虛構甲新站";
        }),
        { decisions },
      );
      const after = await stationByExt(c, "A01");
      expect(after.code).toBe(before.code);
      expect(after.name_zh).toBe("虛構甲新站");
      const aliases = await c.query(
        `select name, alias_type from rail.station_aliases where station_id = $1`,
        [after.id],
      );
      expect(aliases.rows).toEqual([{ name: "虛構甲站", alias_type: "former_name" }]);
      expect(result.revisions).toEqual([
        expect.objectContaining({
          changeType: "rename",
          reviewStatus: "pending",
          entityId: after.id,
        }),
      ]);
      // 再跑一次同一份改名後的快照：不重複產生修訂
      const again = await runImport(
        c,
        modified((s) => {
          s.stations[0].nameZh = "虛構甲新站";
        }),
        { decisions },
      );
      expect(again.stats).toMatchObject({ inserted: 0, updated: 0 });
    });
  });
});

describe("2-8 來源刪除車站", () => {
  it("主資料不刪除，標記 missing_since 並產生待審修訂", async () => {
    await withRollback(async (c) => {
      await insertTestFixtures(c);
      await runImport(c, fictionalSnapshot(), { decisions });
      const a04 = await stationByExt(c, "A04");
      const result = await runImport(
        c,
        modified((s) => {
          s.stations = s.stations.filter((x) => x.externalId !== "A04");
          s.lineStations = s.lineStations.filter((x) => x.stationExternalId !== "A04");
        }),
        { decisions },
      );
      expect(await count(c, `select count(*) from rail.stations where id = $1`, [a04.id])).toBe(1);
      expect(
        await count(
          c,
          `select count(*) from ops.source_records where external_id = 'A04' and missing_since_run_id = $1`,
          [result.runId],
        ),
      ).toBe(2); // station + station_site
      expect(result.stats.missing).toBeGreaterThanOrEqual(1);
      expect(result.revisions).toContainEqual(
        expect.objectContaining({
          entityTable: "rail.stations",
          entityId: a04.id,
          changeType: "status_change",
          reviewStatus: "pending",
        }),
      );
      // 被移除的路段（A03–A04）也不刪除，只標記消失
      expect(result.revisions).toContainEqual(
        expect.objectContaining({ entityTable: "rail.segments", changeType: "status_change" }),
      );
      expect(await count(c, `select count(*) from rail.segments`)).toBe(5);
    });
  });
});

describe("座標變動與可信度", () => {
  it("小幅修正自動套用；大幅移動只產生待審，不改座標", async () => {
    await withRollback(async (c) => {
      await insertTestFixtures(c);
      await runImport(c, fictionalSnapshot(), { decisions });
      const small = await runImport(
        c,
        modified((s) => {
          s.stations[1].position = { lon: 121.0101, lat: 24.0 }; // 約 10 公尺
        }),
        { decisions },
      );
      expect(small.revisions).toEqual([
        expect.objectContaining({ changeType: "update", reviewStatus: "auto_applied" }),
      ]);
      const large = await runImport(
        c,
        modified((s) => {
          s.stations[1].position = { lon: 121.03, lat: 24.0 }; // 約 2 公里
        }),
        { decisions },
      );
      expect(large.revisions).toEqual([
        expect.objectContaining({ changeType: "relocate", reviewStatus: "pending" }),
      ]);
      const { rows } = await c.query<{ lon: number }>(
        `select extensions.st_x(ss.geom::extensions.geometry) as lon from rail.station_sites ss
          where ss.station_id = $1 and ss.site_role = 'current'`,
        [(await stationByExt(c, "A02")).id],
      );
      expect(rows[0].lon).toBeCloseTo(121.0101, 6);
    });
  });

  it("超出臺灣範圍的座標以位置不明處理並列入問題", async () => {
    await withRollback(async (c) => {
      await insertTestFixtures(c);
      const result = await runImport(
        c,
        modified((s) => {
          s.stations[0].position = { lon: 0, lat: 0 };
        }),
        { decisions },
      );
      expect(result.issues.some((i) => i.includes("超出臺灣範圍"))).toBe(true);
      const { rows } = await c.query(
        `select ss.geom, ss.location_precision from rail.station_sites ss where ss.station_id = $1`,
        [(await stationByExt(c, "A01")).id],
      );
      expect(rows[0]).toEqual({ geom: null, location_precision: "unknown" });
    });
  });

  it("低可信度來源不自動覆寫高可信度資料", async () => {
    await withRollback(async (c) => {
      await insertTestFixtures(c);
      await runImport(c, fictionalSnapshot(), { decisions });
      const station = await stationByExt(c, "A01");
      // 以低可信度來源（B）登記同一座車站，再嘗試改名
      await c.query(
        `insert into ops.source_records
           (source_id, system_id, entity_type, external_id, entity_id, payload, payload_hash)
         select d.id, s.system_id, 'station', 'X01', s.id, $2, repeat('0', 64)
           from ops.data_sources d, rail.stations s
          where d.code = $3 and s.id = $1`,
        [station.id, JSON.stringify({ externalId: "X01", nameZh: "虛構甲站" }), TEST_SOURCE_LOW],
      );
      const result = await runImport(c, {
        sourceCode: TEST_SOURCE_LOW,
        systemCode: TEST_SYSTEM,
        stations: [{ externalId: "X01", nameZh: "低可信度改名" }],
      });
      expect(result.revisions).toContainEqual(
        expect.objectContaining({
          changeType: "update",
          reviewStatus: "pending",
          entityId: station.id,
        }),
      );
      expect((await stationByExt(c, "A01")).name_zh).toBe("虛構甲站");
    });
  });
});

describe("路段與里程（BR-13）", () => {
  it("官方站間距離優先，其次累積里程差，都沒有則標記 none", async () => {
    await withRollback(async (c) => {
      await insertTestFixtures(c);
      await runImport(c, fictionalSnapshot(), { decisions });
      const { rows } = await c.query<{
        a: string;
        b: string;
        length_m: number | null;
        length_source: string;
      }>(
        `select least(sa.name_zh, sb.name_zh) as a, greatest(sa.name_zh, sb.name_zh) as b, g.length_m, g.length_source
           from rail.segments g
           join rail.stations sa on sa.id = g.station_a_id
           join rail.stations sb on sb.id = g.station_b_id`,
      );
      const find = (x: string, y: string) =>
        rows.find((r) => [r.a, r.b].sort().join() === [x, y].sort().join());
      expect(find("虛構甲站", "虛構乙站")).toMatchObject({
        length_m: 1200,
        length_source: "official",
      });
      expect(find("虛構乙站", "虛構轉乘站")).toMatchObject({
        length_m: 1300,
        length_source: "official",
      });
      expect(find("虛構戊站", "虛構轉乘站")).toMatchObject({
        length_m: 2200,
        length_source: "official",
      });
      expect(find("虛構轉乘站", "虛構丁站")).toMatchObject({
        length_m: null,
        length_source: "none",
      });
    });
  });
});

describe("2-10 資料品質報告", () => {
  it("數字來自資料庫查詢", async () => {
    await withRollback(async (c) => {
      await insertTestFixtures(c);
      await runImport(c, fictionalSnapshot(), { decisions });
      const q = await collectQuality(c);
      const sys = q.systems.find((s) => s.systemCode === TEST_SYSTEM)!;
      expect(sys).toMatchObject({
        stations: 6,
        stationsWithoutCoordinates: 1,
        stationsWithoutCurrentSite: 0,
        lines: 2,
        segments: 5,
        segmentsWithoutLength: 2,
        missingFromSource: 0,
      });
      expect(q.systems.find((s) => s.systemCode === "tra")).toMatchObject({
        stations: 0,
        segments: 0,
      });
    });
  });
});

describe("BR-14 環狀線：最後一站與第一站之間有路段", () => {
  const loopSnapshot = (): NormalizedSnapshotInput => ({
    sourceCode: TEST_SOURCE,
    systemCode: TEST_SYSTEM_2,
    stations: [
      { externalId: "L1", nameZh: "虛構環一站", position: { lon: 121.2, lat: 24.2 } },
      { externalId: "L2", nameZh: "虛構環二站", position: { lon: 121.21, lat: 24.2 } },
      { externalId: "L3", nameZh: "虛構環三站", position: { lon: 121.21, lat: 24.21 } },
      { externalId: "L4", nameZh: "虛構環四站", position: { lon: 121.2, lat: 24.21 } },
    ],
    lines: [{ externalId: "LOOP", nameZh: "虛構環狀線", lineKind: "loop", isLoop: true }],
    lineStations: ["L1", "L2", "L3", "L4"].map((ext, i) => ({
      lineExternalId: "LOOP",
      seq: i + 1,
      stationExternalId: ext,
    })),
  });

  it("4 站環狀線建立 4 段路段（含 L4→L1），重跑 0 變更", async () => {
    await withRollback(async (c) => {
      await insertTestFixtures(c);
      const first = await runImport(c, loopSnapshot());
      // 4 站、1 線、1 組站序、4 路段
      expect(first.stats.inserted).toBe(4 + 1 + 1 + 4);
      const segs = await c.query<{ a: string; b: string }>(
        `select sa.name_zh as a, sb.name_zh as b
           from rail.line_segments ls
           join rail.lines l on l.id = ls.line_id
           join rail.segments s on s.id = ls.segment_id
           join rail.stations sa on sa.id = s.station_a_id
           join rail.stations sb on sb.id = s.station_b_id
          where l.code = 'loop' order by ls.seq`,
      );
      expect(segs.rows).toHaveLength(4);
      const last = segs.rows[3];
      expect([last.a, last.b].sort()).toEqual(["虛構環一站", "虛構環四站"]);

      const again = await runImport(c, loopSnapshot());
      expect(again.stats).toMatchObject({ inserted: 0, updated: 0, pending: 0, missing: 0 });
    });
  });

  it("非環狀線不補首尾路段", async () => {
    await withRollback(async (c) => {
      await insertTestFixtures(c);
      const snap = loopSnapshot();
      snap.lines = [{ externalId: "LOOP", nameZh: "虛構非環狀線" }];
      const first = await runImport(c, snap);
      expect(first.stats.inserted).toBe(4 + 1 + 1 + 3);
    });
  });
});
