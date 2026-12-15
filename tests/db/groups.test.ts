// 轉乘群組寫入（BR-20、BR-21、D-55）：只寫入接受的群組、冪等、可移出、不改車站身分。
import type pg from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { runImport } from "../../scripts/import/apply.mts";
import {
  applyGroups,
  buildGroupCandidates,
  loadStationPoints,
  type GroupsReview,
} from "../../scripts/import/groups.mts";
import {
  fictionalSnapshot,
  MERGE_A03_B02,
  TEST_SOURCE,
  TEST_SYSTEM,
  TEST_SYSTEM_2,
} from "../fixtures/fictional-network.mts";
import { closeClient, insertTestFixtures, withRollback } from "./helpers.mts";

afterAll(closeClient);

/** 虛構測試捷運＋虛構測試鐵路 R01（距測試捷運「虛構轉乘站」約 20 公尺）。 */
async function setup(c: pg.ClientBase): Promise<{ metro: string; rail: string; far: string }> {
  await insertTestFixtures(c);
  await runImport(c, fictionalSnapshot(), { decisions: MERGE_A03_B02, triggeredBy: "test" });
  await runImport(
    c,
    {
      sourceCode: TEST_SOURCE,
      systemCode: TEST_SYSTEM_2,
      stations: [
        { externalId: "R01", nameZh: "虛構轉乘站", position: { lon: 121.0202, lat: 24.0 } },
        { externalId: "R02", nameZh: "虛構遠站", position: { lon: 121.5, lat: 24.5 } },
      ],
      lines: [],
      lineStations: [],
    },
    { triggeredBy: "test" },
  );
  const code = async (system: string, name: string) =>
    (
      await c.query<{ code: string }>(
        `select s.code from rail.stations s join rail.systems y on y.id = s.system_id where y.code = $1 and s.name_zh = $2`,
        [system, name],
      )
    ).rows[0].code;
  return {
    metro: await code(TEST_SYSTEM, "虛構轉乘站"),
    rail: await code(TEST_SYSTEM_2, "虛構轉乘站"),
    far: await code(TEST_SYSTEM_2, "虛構遠站"),
  };
}

const review = (decision: "accept" | "reject" | "pending", members: string[]): GroupsReview => ({
  groups: [{ code: "grp-test", nameZh: "虛構轉乘群組", decision, members }],
});

const groupOf = async (c: pg.ClientBase, code: string) =>
  (
    await c.query<{ group_code: string | null }>(
      `select g.code as group_code from rail.stations s left join rail.station_groups g on g.id = s.group_id where s.code = $1`,
      [code],
    )
  ).rows[0].group_code;

describe("3-4 轉乘群組", () => {
  it("候選：不同系統相近的同名車站成為一組，同系統其他站不入組", async () => {
    await withRollback(async (c) => {
      const s = await setup(c);
      const test = (await loadStationPoints(c)).filter((p) => p.systemCode.startsWith("test-"));
      const groups = buildGroupCandidates(test);
      expect(groups).toHaveLength(1);
      expect(groups[0].members.map((m) => m.code).sort()).toEqual([s.metro, s.rail].sort());
      expect(groups[0].nameMatch).toBe(true);
    });
  });

  it("接受的群組寫入群組與成員，重跑 0 變更；車站代碼與名稱不變", async () => {
    await withRollback(async (c) => {
      const s = await setup(c);
      const before = await c.query(
        `select code, name_zh, system_id from rail.stations order by code`,
      );
      const first = await applyGroups(c, review("accept", [s.metro, s.rail]));
      expect(first.stats).toMatchObject({ inserted: 1, updated: 2 });
      expect(await groupOf(c, s.metro)).toBe("grp-test");
      expect(await groupOf(c, s.rail)).toBe("grp-test");
      const g = await c.query<{ lon: number; lat: number }>(
        `select extensions.st_x(display_geom::extensions.geometry) as lon, extensions.st_y(display_geom::extensions.geometry) as lat
           from rail.station_groups where code = 'grp-test'`,
      );
      expect(g.rows[0].lon).toBeCloseTo(121.0201, 4);
      const revisions = await c.query(
        `select count(*)::int as n from ops.data_revisions where reason like '轉乘群組%' and review_status = 'approved'`,
      );
      expect(revisions.rows[0].n).toBe(3);

      const again = await applyGroups(c, review("accept", [s.metro, s.rail]));
      expect(again.stats).toMatchObject({ inserted: 0, updated: 0 });
      const after = await c.query(
        `select code, name_zh, system_id from rail.stations order by code`,
      );
      expect(after.rows).toEqual(before.rows);
    });
  });

  it("pending 與 reject 不寫入", async () => {
    await withRollback(async (c) => {
      const s = await setup(c);
      for (const d of ["pending", "reject"] as const) {
        const out = await applyGroups(c, review(d, [s.metro, s.rail]));
        expect(out.stats).toMatchObject({ inserted: 0, updated: 0 });
      }
      expect(
        Number((await c.query(`select count(*) from rail.station_groups`)).rows[0].count),
      ).toBe(0);
    });
  });

  it("審核檔刪掉成員或改為 reject 時，車站移出群組（群組列保留）", async () => {
    await withRollback(async (c) => {
      const s = await setup(c);
      await applyGroups(c, review("accept", [s.metro, s.far]));
      expect(await groupOf(c, s.far)).toBe("grp-test");
      const edited = await applyGroups(c, review("accept", [s.metro, s.rail]));
      expect(edited.changes).toContain(`車站 ${s.far} 移出群組 grp-test`);
      expect(await groupOf(c, s.far)).toBeNull();
      expect(await groupOf(c, s.rail)).toBe("grp-test");
      await applyGroups(c, review("reject", [s.metro, s.rail]));
      expect(await groupOf(c, s.metro)).toBeNull();
      expect(
        Number((await c.query(`select count(*) from rail.station_groups`)).rows[0].count),
      ).toBe(1);
    });
  });

  it("拒絕同系統兩站組成群組、拒絕不存在的車站", async () => {
    await withRollback(async (c) => {
      const s = await setup(c);
      await expect(applyGroups(c, review("accept", [s.rail, s.far]))).rejects.toThrow(/同一系統/);
    });
    await withRollback(async (c) => {
      const s = await setup(c);
      await expect(applyGroups(c, review("accept", [s.metro, "no-such-station"]))).rejects.toThrow(
        /不存在/,
      );
    });
  });
});

describe("3-2 人工審核的舊站名別名", () => {
  it("新增別名、重跑不重複、不改站名；車站不存在或與現行站名相同時拒絕", async () => {
    const { applyAliases } = await import("../../scripts/import/aliases.mts");
    await withRollback(async (c) => {
      const s = await setup(c);
      const review = {
        aliases: [
          {
            station: s.rail,
            name: "虛構舊站",
            type: "former_name" as const,
            lang: "zh-Hant",
            confidence: "B" as const,
            evidence: "虛構佐證",
          },
        ],
      };
      expect(await applyAliases(c, review)).toMatchObject({ inserted: 1, unchanged: 0 });
      expect(await applyAliases(c, review)).toMatchObject({ inserted: 0, unchanged: 1 });
      const st = await c.query(`select name_zh from rail.stations where code = $1`, [s.rail]);
      expect(st.rows[0].name_zh).toBe("虛構轉乘站");
      const alias = await c.query(
        `select a.name, a.source_note from rail.station_aliases a join rail.stations s on s.id = a.station_id where s.code = $1`,
        [s.rail],
      );
      expect(alias.rows).toEqual([{ name: "虛構舊站", source_note: "虛構佐證" }]);
    });
    await withRollback(async (c) => {
      await setup(c);
      await expect(
        applyAliases(c, {
          aliases: [
            {
              station: "no-such",
              name: "x",
              type: "former_name",
              lang: "zh-Hant",
              confidence: "B",
              evidence: "e",
            },
          ],
        }),
      ).rejects.toThrow(/不存在/);
    });
    await withRollback(async (c) => {
      const s = await setup(c);
      await expect(
        applyAliases(c, {
          aliases: [
            {
              station: s.rail,
              name: "虛構轉乘站",
              type: "former_name",
              lang: "zh-Hant",
              confidence: "B",
              evidence: "e",
            },
          ],
        }),
      ).rejects.toThrow(/現行站名相同/);
    });
  });
});
