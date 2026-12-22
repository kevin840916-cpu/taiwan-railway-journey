// Phase 4 業務規則測試（驗收 4B；docs/BUSINESS_RULES.md）。以虛構路網重現，交易結束 rollback。
// BR-03（定位不自動建立造訪）與 BR-90（前端不硬編碼分母）屬於網站程式，分別由 E2E 與原始碼檢查驗證。
// BR-04、BR-04b（深度探索）需要生活紀錄表，移到 Phase 5。
import { afterAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { closeClient, withRollback } from "./helpers.mts";
import {
  USER_A,
  USER_B,
  asUser,
  createJournalFixture,
  insertRide,
  insertVisit,
  mustAsUser,
  stationStatus,
  type JournalFixture,
} from "./journal-fixture.mts";

afterAll(closeClient);

const BOTH = [USER_A, USER_B];

interface Completion {
  stations_total: string;
  stations_unlocked: string;
  segments_total: string;
  segments_ridden: string;
  length_total_m: string;
  length_ridden_m: string;
  missing_length_count: string;
  estimated_length_count: string;
}

async function systemCompletion(
  c: pg.ClientBase,
  f: JournalFixture,
  system: string,
  users = [USER_A],
  mode: "any" | "all" = "any",
  includeAll = false,
): Promise<Completion> {
  return mustAsUser(c, USER_A, async () => {
    const { rows } = await c.query<Completion>(
      `select * from journal.system_completion($1, $2::uuid[], $3, $4) where system_code = $5`,
      [f.ws, users, mode, includeAll, system],
    );
    return rows[0]!;
  });
}

async function lineCompletion(
  c: pg.ClientBase,
  f: JournalFixture,
  code: string,
  users = [USER_A],
): Promise<Completion> {
  return mustAsUser(c, USER_A, async () => {
    const { rows } = await c.query<Completion>(
      `select * from journal.line_completion($1, $2::uuid[], 'any') where line_code = $3`,
      [f.ws, users, code],
    );
    return rows[0]!;
  });
}

describe("車站狀態與造訪（BR-01、05、06、10、51、52、61）", () => {
  it("BR-01：開車造訪即解鎖；BR-10a：不影響路段完乘", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      await mustAsUser(c, USER_A, () =>
        insertVisit(c, f, { station: "m4", arrivalMode: "car", participants: [USER_A] }),
      );
      const status = await stationStatus(c, f, USER_A, [USER_A], "any");
      expect(status.get("m4")?.status).toBe("unlocked");
      const sys = await systemCompletion(c, f, "test-metro");
      expect(sys.segments_ridden).toBe("0");
      expect(sys.stations_unlocked).toBe("1");
    });
  });

  it("BR-05：同站造訪 3 次，解鎖數只算 1，造訪次數 3；BR-06 首次與最近日期", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      await mustAsUser(c, USER_A, async () => {
        await insertVisit(c, f, { station: "m1", on: "2024-05-01", participants: [USER_A] });
        await insertVisit(c, f, {
          station: "m1",
          on: "2019-03-01",
          precision: "month",
          participants: [USER_A],
        });
        await insertVisit(c, f, { station: "m1", on: null, participants: [USER_A] });
      });
      const s = (await stationStatus(c, f, USER_A, [USER_A], "any")).get("m1")!;
      expect(s.visit_count).toBe("3");
      expect([s.first_on, s.first_precision, s.last_on]).toEqual([
        "2019-03-01",
        "month",
        "2024-05-01",
      ]);
      expect((await systemCompletion(c, f, "test-metro")).stations_unlocked).toBe("1");
    });
  });

  it("BR-06：全部日期不詳時，仍解鎖但沒有首次／最近日期", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      await mustAsUser(c, USER_A, () =>
        insertVisit(c, f, { station: "m2", on: null, participants: [USER_A] }),
      );
      const s = (await stationStatus(c, f, USER_A, [USER_A], "any")).get("m2")!;
      expect([s.status, s.first_on, s.last_on]).toEqual(["unlocked", null, null]);
    });
  });

  it("BR-61：日期只填年份時以該年 1 月 1 日儲存並保留精度", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      await mustAsUser(c, USER_A, () =>
        insertVisit(c, f, {
          station: "m2",
          on: "2015-01-01",
          precision: "year",
          participants: [USER_A],
        }),
      );
      const s = (await stationStatus(c, f, USER_A, [USER_A], "any")).get("m2")!;
      expect([s.first_on, s.first_precision]).toEqual(["2015-01-01", "year"]);
    });
  });

  it("BR-51：一筆造訪參與者為 A、B，四種視角都已解鎖", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      await mustAsUser(c, USER_A, () => insertVisit(c, f, { station: "m1", participants: BOTH }));
      for (const [users, mode] of [
        [[USER_A], "any"],
        [[USER_B], "any"],
        [BOTH, "any"],
        [BOTH, "all"],
      ] as const) {
        const s = await stationStatus(c, f, USER_B, [...users], mode);
        expect(s.get("m1")?.status, `${users.length} 人 ${mode}`).toBe("unlocked");
      }
    });
  });

  it("BR-52：A、B 不同日各自造訪同站，共同視角未解鎖，任一人視角已解鎖", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      await mustAsUser(c, USER_A, () =>
        insertVisit(c, f, { station: "m1", on: "2026-01-01", participants: [USER_A] }),
      );
      await mustAsUser(c, USER_B, () =>
        insertVisit(c, f, { station: "m1", on: "2026-02-01", participants: [USER_B] }),
      );
      expect((await stationStatus(c, f, USER_A, BOTH, "all")).has("m1")).toBe(false);
      expect((await stationStatus(c, f, USER_A, BOTH, "any")).get("m1")?.status).toBe("unlocked");
      expect((await stationStatus(c, f, USER_A, [USER_B], "any")).get("m1")?.first_on).toBe(
        "2026-02-01",
      );
    });
  });

  it("軟刪除的造訪不列入計算；復原後回來", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      const id = await mustAsUser(c, USER_A, () =>
        insertVisit(c, f, { station: "m1", participants: [USER_A] }),
      );
      await mustAsUser(c, USER_A, () =>
        c.query(`update journal.station_visits set deleted_at = now() where id = $1`, [id]),
      );
      expect((await stationStatus(c, f, USER_A, [USER_A], "any")).has("m1")).toBe(false);
      await mustAsUser(c, USER_A, () =>
        c.query(`update journal.station_visits set deleted_at = null where id = $1`, [id]),
      );
      expect((await stationStatus(c, f, USER_A, [USER_A], "any")).get("m1")?.status).toBe(
        "unlocked",
      );
    });
  });

  it("視角參數不合法時直接報錯", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      const bad = await asUser(c, USER_A, async () =>
        c.query(`select * from journal.station_status($1, $2::uuid[], 'both')`, [f.ws, [USER_A]]),
      );
      expect(bad.ok ? "" : bad.error).toContain("視角模式");
      const empty = await asUser(c, USER_A, async () =>
        c.query(`select * from journal.station_status($1, '{}'::uuid[], 'any')`, [f.ws]),
      );
      expect(empty.ok ? "" : empty.error).toContain("至少要指定 1 位使用者");
    });
  });
});

describe("乘車（BR-08、10b、11、12、13、D-14）", () => {
  it("BR-10b：搭車經過中途站為曾經過，相鄰路段計入完乘", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      await mustAsUser(c, USER_A, () => insertRide(c, f, ["m1", "m2", "m3"], [USER_A]));
      const s = await stationStatus(c, f, USER_A, [USER_A], "any");
      expect(["m1", "m2", "m3"].map((k) => s.get(k)?.status)).toEqual([
        "passed",
        "passed",
        "passed",
      ]);
      expect(s.has("m4")).toBe(false);
      const sys = await systemCompletion(c, f, "test-metro");
      expect([sys.segments_ridden, sys.stations_unlocked]).toEqual(["2", "0"]);
    });
  });

  it("BR-08：乘車同時登記上下車站造訪 → 上下車站已解鎖、中途站曾經過", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      await mustAsUser(c, USER_A, async () => {
        const ride = await insertRide(c, f, ["m1", "m2", "m3"], [USER_A]);
        for (const st of ["m1", "m3"]) {
          const v = await insertVisit(c, f, { station: st, participants: [USER_A] });
          await c.query(
            `update journal.station_visits set ride_id = $1, created_via = 'ride_form' where id = $2`,
            [ride, v],
          );
        }
      });
      const s = await stationStatus(c, f, USER_A, [USER_A], "any");
      expect(["m1", "m2", "m3"].map((k) => s.get(k)?.status)).toEqual([
        "unlocked",
        "passed",
        "unlocked",
      ]);
    });
  });

  it("BR-11：路徑必須連續並從上車站到下車站（不能只給起訖站）", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      // 沒有路段
      const noPath = await asUser(c, USER_A, async () => {
        const {
          rows: [r],
        } = await c.query<{ id: string }>(
          `insert into journal.train_rides (workspace_id, system_id, board_station_id, alight_station_id, ride_on, date_precision)
           values ($1, $2, $3, $4, '2026-01-01', 'day') returning id`,
          [f.ws, f.system["test-metro"], f.station.m2, f.station.m4],
        );
        await c.query(
          `insert into journal.ride_participants (ride_id, workspace_id, user_id) values ($1, $2, $3)`,
          [r!.id, f.ws, USER_A],
        );
      });
      expect(noPath.ok ? "" : noPath.error).toContain("至少要有一段路徑");
      // 兩條路徑都可以，各自是有效的選擇
      expect(
        (await asUser(c, USER_A, () => insertRide(c, f, ["m2", "m3", "m4"], [USER_A]))).ok,
      ).toBe(true);
      expect(
        (await asUser(c, USER_A, () => insertRide(c, f, ["m2", "m5", "m4"], [USER_A]))).ok,
      ).toBe(true);
      // 不連續（m1→m2 之後直接 m3→m4）
      const gap = await asUser(c, USER_A, async () => {
        const id = await insertRide(c, f, ["m1", "m2"], [USER_A]);
        await c.query(`update journal.train_rides set alight_station_id = $1 where id = $2`, [
          f.station.m4,
          id,
        ]);
        await c.query(
          `insert into journal.ride_segments (ride_id, workspace_id, seq, segment_id, direction)
           values ($1, $2, 2, $3, case when $4::uuid < $5::uuid then 'a_to_b' else 'b_to_a' end)`,
          [id, f.ws, f.segment["m3-m4"], f.station.m3, f.station.m4],
        );
      });
      expect(gap.ok ? "" : gap.error).toContain("首尾相接");
    });
  });

  it("D-14：環狀線上下車同站，經過其他車站的路徑可以儲存", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      const loop = await asUser(c, USER_A, () =>
        insertRide(c, f, ["m2", "m3", "m4", "m5", "m2"], [USER_A]),
      );
      expect(loop.ok).toBe(true);
      const s = await stationStatus(c, f, USER_A, [USER_A], "any");
      expect(["m2", "m3", "m4", "m5"].map((k) => s.get(k)?.status)).toEqual([
        "passed",
        "passed",
        "passed",
        "passed",
      ]);
      const l2 = await lineCompletion(c, f, "test-l2");
      expect([l2.segments_ridden, l2.segments_total]).toEqual(["4", "4"]);
    });
  });

  it("上下車站必須屬於所選系統", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      const res = await asUser(c, USER_A, async () =>
        c.query(
          `insert into journal.train_rides (workspace_id, system_id, board_station_id, alight_station_id, ride_on, date_precision)
           values ($1, $2, $3, $4, '2026-01-01', 'day')`,
          [f.ws, f.system["test-metro"], f.station.m1, f.station.r1],
        ),
      );
      expect(res.ok ? "" : res.error).toContain("必須屬於所選的鐵道系統");
    });
  });

  it("BR-12：共用路段搭乘一次，兩條路線完乘都增加，系統只算一次", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      await mustAsUser(c, USER_A, () => insertRide(c, f, ["m2", "m3"], [USER_A]));
      const l1 = await lineCompletion(c, f, "test-l1");
      const l2 = await lineCompletion(c, f, "test-l2");
      expect([l1.segments_ridden, l1.length_ridden_m]).toEqual(["1", "2000"]);
      expect([l2.segments_ridden, l2.length_ridden_m]).toEqual(["1", "2000"]);
      const sys = await systemCompletion(c, f, "test-metro");
      expect([sys.segments_ridden, sys.segments_total, sys.length_ridden_m]).toEqual([
        "1",
        "5",
        "2000",
      ]);
    });
  });

  it("BR-13：同路段搭兩次，累計里程 2 倍、不重複里程 1 倍；估算長度另列", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      await mustAsUser(c, USER_A, async () => {
        await insertRide(c, f, ["m1", "m2", "m3"], [USER_A]);
        await insertRide(c, f, ["m3", "m2", "m1"], [USER_A], "2026-02-01");
      });
      const m = await mustAsUser(
        c,
        USER_A,
        async () =>
          (await c.query(`select * from journal.mileage($1, $2::uuid[], 'any')`, [f.ws, [USER_A]]))
            .rows[0],
      );
      expect(m).toEqual({
        cumulative_m: "6000",
        unique_m: "3000",
        cumulative_estimated_m: "4000",
        unique_estimated_m: "2000",
        missing_length_count: "0",
      });
    });
  });

  it("BR-13b：路段無長度時回報缺長度數，讓畫面改用路段數", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      await mustAsUser(c, USER_A, () => insertRide(c, f, ["m3", "m4"], [USER_A]));
      const l1 = await lineCompletion(c, f, "test-l1");
      expect([
        l1.missing_length_count,
        l1.segments_ridden,
        l1.segments_total,
        l1.length_ridden_m,
      ]).toEqual(["1", "1", "3", "0"]);
      const m = await mustAsUser(
        c,
        USER_A,
        async () =>
          (await c.query(`select * from journal.mileage($1, $2::uuid[], 'any')`, [f.ws, [USER_A]]))
            .rows[0],
      );
      expect(m.missing_length_count).toBe("1");
    });
  });

  it("路段被新路段取代時，舊乘車計入新路段的完乘（BR-40）", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      await mustAsUser(c, USER_A, () => insertRide(c, f, ["m1", "m2"], [USER_A]));
      // 以 postgres 模擬主資料更新：m1-m2 之間新增路段（同兩站，不同路徑代碼）並取代舊路段。
      const {
        rows: [nw],
      } = await c.query<{ id: string }>(
        `insert into rail.segments (system_id, station_a_id, station_b_id, path_code, length_m, length_source, confidence)
         select system_id, station_a_id, station_b_id, 'new', 900, 'official', 'D' from rail.segments where id = $1
         returning id`,
        [f.segment["m1-m2"]],
      );
      await c.query(`update rail.segments set is_superseded = true where id = $1`, [
        f.segment["m1-m2"],
      ]);
      await c.query(
        `insert into rail.segment_supersessions (old_segment_id, new_segment_id) values ($1, $2)`,
        [f.segment["m1-m2"], nw!.id],
      );
      const sys = await systemCompletion(c, f, "test-metro");
      expect([sys.segments_ridden, sys.length_ridden_m]).toEqual(["1", "900"]);
    });
  });
});

describe("轉乘與分母（BR-20、22、33、34、35）", () => {
  it("BR-20：三個系統同名站各自解鎖、各自計入系統", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      await mustAsUser(c, USER_A, async () => {
        await insertVisit(c, f, { station: "m3", participants: [USER_A] });
        await insertVisit(c, f, { station: "r1", participants: [USER_A] });
      });
      const s = await stationStatus(c, f, USER_A, [USER_A], "any");
      expect([s.get("m3")?.status, s.get("r1")?.status, s.has("h1")]).toEqual([
        "unlocked",
        "unlocked",
        false,
      ]);
      expect((await systemCompletion(c, f, "test-metro")).stations_unlocked).toBe("1");
      expect((await systemCompletion(c, f, "test-rail")).stations_unlocked).toBe("1");
      expect((await systemCompletion(c, f, "test-hsr")).stations_unlocked).toBe("0");
    });
  });

  it("BR-22：同系統兩線交會站，系統只計一次，兩條路線各計一次", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      await mustAsUser(c, USER_A, () =>
        insertVisit(c, f, { station: "m2", participants: [USER_A] }),
      );
      expect((await systemCompletion(c, f, "test-metro")).stations_unlocked).toBe("1");
      expect((await lineCompletion(c, f, "test-l1")).stations_unlocked).toBe("1");
      expect((await lineCompletion(c, f, "test-l2")).stations_unlocked).toBe("1");
    });
  });

  it("BR-33：遷站前造訪舊址計入現行解鎖；遷站後造訪舊址只計入歷史探索", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      await mustAsUser(c, USER_A, () =>
        insertVisit(c, f, {
          station: "mr",
          site: f.formerSite.mr,
          on: "2005-06-01",
          participants: [USER_A],
        }),
      );
      expect((await stationStatus(c, f, USER_A, [USER_A], "any")).get("mr")?.status).toBe(
        "unlocked",
      );

      // 以下改由 B 的視角檢查遷站後的造訪
      await mustAsUser(c, USER_B, () =>
        insertVisit(c, f, {
          station: "mr",
          site: f.formerSite.mr,
          on: "2020-06-01",
          participants: [USER_B],
        }),
      );
      const b = (await stationStatus(c, f, USER_B, [USER_B], "any")).get("mr")!;
      expect([b.status, b.visit_count]).toEqual(["unvisited", "1"]);
      const hist = await mustAsUser(
        c,
        USER_B,
        async () =>
          (
            await c.query(`select * from journal.historical_exploration($1, $2::uuid[], 'any')`, [
              f.ws,
              [USER_B],
            ])
          ).rows[0],
      );
      expect(hist).toEqual({ sites_total: "2", sites_explored: "1" });
    });
  });

  it("A-08：日期精度不足以判斷時歸入歷史探索", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      // 2010 年（只知年份）：期間跨過 2010-06-30 停用日，無法判斷 → 歷史探索
      await mustAsUser(c, USER_A, () =>
        insertVisit(c, f, {
          station: "mr",
          site: f.formerSite.mr,
          on: "2010-01-01",
          precision: "year",
          participants: [USER_A],
        }),
      );
      expect((await stationStatus(c, f, USER_A, [USER_A], "any")).get("mr")?.status).toBe(
        "unvisited",
      );
      // 日期不詳 → 歷史探索
      await mustAsUser(c, USER_A, () =>
        insertVisit(c, f, {
          station: "mr",
          site: f.formerSite.mr,
          on: null,
          participants: [USER_A],
        }),
      );
      expect((await stationStatus(c, f, USER_A, [USER_A], "any")).get("mr")?.status).toBe(
        "unvisited",
      );
      // 2010 年 6 月（只知月份）：整個月都在使用期間內 → 現行解鎖
      await mustAsUser(c, USER_A, () =>
        insertVisit(c, f, {
          station: "mr",
          site: f.formerSite.mr,
          on: "2010-06-01",
          precision: "month",
          participants: [USER_A],
        }),
      );
      expect((await stationStatus(c, f, USER_A, [USER_A], "any")).get("mr")?.status).toBe(
        "unlocked",
      );
    });
  });

  it("BR-34：未通車、位置不明、暫停營運不在預設分母；含全部時暫停營運才納入", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      // 預設分母：m1～m5、mr（m6 暫停、m7 未通車、m8 位置不明、mz/mx 已裁撤都排除）
      expect((await systemCompletion(c, f, "test-metro")).stations_total).toBe("6");
      expect(
        (await systemCompletion(c, f, "test-metro", [USER_A], "any", true)).stations_total,
      ).toBe("7");
      const l1 = await lineCompletion(c, f, "test-l1");
      expect(l1.stations_total).toBe("5"); // m1～m4、mr
      // 分子 ⊆ 分母：造訪暫停營運車站不增加預設分子
      await mustAsUser(c, USER_A, () =>
        insertVisit(c, f, { station: "m6", participants: [USER_A] }),
      );
      expect((await systemCompletion(c, f, "test-metro")).stations_unlocked).toBe("0");
      expect(
        (await systemCompletion(c, f, "test-metro", [USER_A], "any", true)).stations_unlocked,
      ).toBe("1");
    });
  });

  it("BR-35：歷史站址探索與現行完成率分開；不可合法造訪的站址不在預設分母", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      await mustAsUser(c, USER_A, () =>
        insertVisit(c, f, { station: "mz", participants: [USER_A] }),
      );
      const q = async (includeAll: boolean) =>
        mustAsUser(
          c,
          USER_A,
          async () =>
            (
              await c.query(
                `select * from journal.historical_exploration($1, $2::uuid[], 'any', $3)`,
                [f.ws, [USER_A], includeAll],
              )
            ).rows[0],
        );
      // 預設：mz 站址、mr 舊址（mx 不可合法造訪排除）
      expect(await q(false)).toEqual({ sites_total: "2", sites_explored: "1" });
      expect(await q(true)).toEqual({ sites_total: "3", sites_explored: "1" });
      // 已裁撤車站有造訪，地圖顯示已解鎖，但不計入現行完成率
      expect((await stationStatus(c, f, USER_A, [USER_A], "any")).get("mz")?.status).toBe(
        "unlocked",
      );
      expect((await systemCompletion(c, f, "test-metro")).stations_unlocked).toBe("0");
    });
  });
});

describe("路線完成率的鍵", () => {
  it("回傳系統代碼，(系統, 路線) 不重複（路線代碼只在系統內唯一）", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      const rows = await mustAsUser(
        c,
        USER_A,
        async () =>
          (
            await c.query<{ system_code: string | null; line_code: string }>(
              `select system_code, line_code from journal.line_completion($1, $2::uuid[], 'any')`,
              [f.ws, [USER_A]],
            )
          ).rows,
      );
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((r) => r.system_code)).toBe(true);
      const keys = rows.map((r) => `${r.system_code}/${r.line_code}`);
      expect(new Set(keys).size).toBe(keys.length);
    });
  });
});
