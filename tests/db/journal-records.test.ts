// Phase 4 寫入函式測試（supabase/migrations/20261216000500_journal_records.sql）。虛構路網，交易結束 rollback。
import { afterAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { closeClient, withRollback } from "./helpers.mts";
import {
  USER_A,
  USER_B,
  USER_C,
  asUser,
  createJournalFixture,
  mustAsUser,
  stationStatus,
  type JournalFixture,
} from "./journal-fixture.mts";

afterAll(closeClient);

const BOTH = [USER_A, USER_B];

async function recordVisit(
  c: pg.ClientBase,
  f: JournalFixture,
  station: string,
  participants: string[],
  siteKey: string | null = null,
  ws = f.ws,
): Promise<string> {
  const { rows } = await c.query<{ id: string }>(
    `select journal.record_visit($1, $2, $3, '2026-03-01', 'day', $4::uuid[]) as id`,
    [ws, `test-${station}`, siteKey, participants],
  );
  return rows[0]!.id;
}

async function recordRide(
  c: pg.ClientBase,
  f: JournalFixture,
  path: string[],
  participants: string[],
  registerVisits = true,
): Promise<string> {
  const { rows } = await c.query<{ id: string }>(
    `select journal.record_ride($1, 'test-metro', $2::text[], '2026-03-01', 'day', $3::uuid[], $4) as id`,
    [f.ws, path.map((s) => `test-${s}`), participants, registerVisits],
  );
  return rows[0]!.id;
}

describe("站址 key（與靜態匯出檔一致）", () => {
  it("第一個現行站址為 current，舊址為 former-1", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      const rows = await mustAsUser(c, USER_A, async () => {
        const res = await c.query<{ site_id: string; site_key: string }>(
          `select site_id, site_key from journal.site_keys($1) order by ordinal`,
          [f.station["mr"]],
        );
        return res.rows;
      });
      expect(rows).toEqual([
        { site_id: f.site["mr"], site_key: "current" },
        { site_id: f.formerSite["mr"], site_key: "former-1" },
      ]);
    });
  });
});

describe("record_visit", () => {
  it("預設現行站址、參與者去重；指定 former-1 時寫入舊址", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      const [current, former] = await mustAsUser(c, USER_A, async () => [
        await recordVisit(c, f, "mr", [USER_A, USER_B, USER_A]),
        await recordVisit(c, f, "mr", [USER_A], "former-1"),
      ]);
      const { rows } = await c.query<{
        id: string;
        site_id: string;
        created_by: string;
        via: string;
      }>(
        `select id, site_id, created_by, created_via as via from journal.station_visits where id = any($1)`,
        [[current, former]],
      );
      const byId = new Map(rows.map((r) => [r.id, r]));
      expect(byId.get(current)?.site_id).toBe(f.site["mr"]);
      expect(byId.get(former)?.site_id).toBe(f.formerSite["mr"]);
      expect(byId.get(current)?.created_by).toBe(USER_A);
      expect(byId.get(current)?.via).toBe("quick");
      const { rows: p } = await c.query(
        `select user_id from journal.visit_participants where visit_id = $1 order by user_id`,
        [current],
      );
      expect(p.map((r) => r.user_id)).toEqual([USER_A, USER_B]);
    });
  });

  it("不存在的車站、站址或空的參與者都會失敗且不留下資料", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      for (const fn of [
        () => recordVisit(c, f, "nope", [USER_A]),
        () => recordVisit(c, f, "m1", [USER_A], "former-9"),
        () => recordVisit(c, f, "m1", []),
      ]) {
        const res = await asUser(c, USER_A, fn);
        expect(res.ok).toBe(false);
      }
      const { rows } = await c.query(`select count(*)::int as n from journal.station_visits`);
      expect(rows[0].n).toBe(0);
    });
  });

  it("非成員 C 不能寫入別人的空間；參與者不能是非成員", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      const byC = await asUser(c, USER_C, () => recordVisit(c, f, "m1", [USER_C]));
      expect(byC.ok).toBe(false);
      const stranger = await asUser(c, USER_A, () => recordVisit(c, f, "m1", [USER_A, USER_C]));
      expect(stranger.ok).toBe(false);
    });
  });
});

describe("update_visit", () => {
  it("修改日期、站址與參與者（一次交易內替換）", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      const id = await mustAsUser(c, USER_A, () => recordVisit(c, f, "mr", BOTH));
      await mustAsUser(c, USER_B, () =>
        c.query(
          `select journal.update_visit($1, 'former-1', '2015-01-01', 'year', $2::uuid[], 'car', ' 舊站房 ')`,
          [id, [USER_B]],
        ),
      );
      const { rows } = await c.query(
        `select site_id, to_char(visited_on, 'YYYY-MM-DD') as on, date_precision, arrival_mode, note
           from journal.station_visits where id = $1`,
        [id],
      );
      expect(rows[0]).toEqual({
        site_id: f.formerSite["mr"],
        on: "2015-01-01",
        date_precision: "year",
        arrival_mode: "car",
        note: "舊站房",
      });
      const { rows: p } = await c.query(
        `select user_id from journal.visit_participants where visit_id = $1`,
        [id],
      );
      expect(p.map((r) => r.user_id)).toEqual([USER_B]);
    });
  });

  it("非成員看不到紀錄，修改失敗", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      const id = await mustAsUser(c, USER_A, () => recordVisit(c, f, "m1", [USER_A]));
      const res = await asUser(c, USER_C, () =>
        c.query(
          `select journal.update_visit($1, null, '2026-01-01', 'day', $2::uuid[], null, null)`,
          [id, [USER_A]],
        ),
      );
      expect(res.ok).toBe(false);
    });
  });
});

describe("record_ride", () => {
  it("BR-08：同時登記上下車站造訪，上下車站已解鎖、中途站曾經過", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      const ride = await mustAsUser(c, USER_A, () => recordRide(c, f, ["m1", "m2", "m3"], BOTH));
      const s = await stationStatus(c, f, USER_A, BOTH, "all");
      expect(["m1", "m2", "m3"].map((k) => s.get(k)?.status)).toEqual([
        "unlocked",
        "passed",
        "unlocked",
      ]);
      const { rows } = await c.query(
        `select seq, direction from journal.ride_segments where ride_id = $1 order by seq`,
        [ride],
      );
      expect(rows).toHaveLength(2);
      const { rows: v } = await c.query(
        `select count(*)::int as n from journal.station_visits where ride_id = $1 and created_via = 'ride_form'`,
        [ride],
      );
      expect(v[0].n).toBe(2);
    });
  });

  it("ride_path 依搭乘順序還原車站（含反向路段）；非成員看不到", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      const ride = await mustAsUser(c, USER_A, () =>
        recordRide(c, f, ["m3", "m2", "m1"], [USER_A]),
      );
      const path = await mustAsUser(c, USER_B, async () => {
        const { rows } = await c.query(`select system_code, stations from journal.ride_path($1)`, [
          ride,
        ]);
        return rows;
      });
      expect(path).toEqual([
        { system_code: "test-metro", stations: ["test-m3", "test-m2", "test-m1"] },
      ]);
      const byC = await mustAsUser(c, USER_C, async () => {
        const { rows } = await c.query(`select * from journal.ride_path($1)`, [ride]);
        return rows;
      });
      expect(byC).toEqual([]);
    });
  });

  it("不勾選同時登記時，上下車站只算曾經過", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      await mustAsUser(c, USER_A, () => recordRide(c, f, ["m1", "m2"], [USER_A], false));
      const s = await stationStatus(c, f, USER_A, [USER_A], "any");
      expect([s.get("m1")?.status, s.get("m2")?.status]).toEqual(["passed", "passed"]);
    });
  });

  it("D-14：環狀上下車同站只建立一筆造訪", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      const ride = await mustAsUser(c, USER_A, () =>
        recordRide(c, f, ["m2", "m3", "m4", "m5", "m2"], [USER_A]),
      );
      const { rows } = await c.query(
        `select count(*)::int as n from journal.station_visits where ride_id = $1`,
        [ride],
      );
      expect(rows[0].n).toBe(1);
    });
  });

  it("相鄰兩站沒有路段、系統不存在或只有一站時失敗，整筆不留下", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      const attempts: Array<() => Promise<unknown>> = [
        () => recordRide(c, f, ["m1", "m3"], [USER_A]),
        () => recordRide(c, f, ["m1"], [USER_A]),
        () =>
          c.query(
            `select journal.record_ride($1, 'nope', array['test-m1','test-m2'], '2026-03-01', 'day', $2::uuid[])`,
            [f.ws, [USER_A]],
          ),
      ];
      for (const fn of attempts) {
        expect((await asUser(c, USER_A, fn)).ok).toBe(false);
      }
      const { rows } = await c.query(`select count(*)::int as n from journal.train_rides`);
      expect(rows[0].n).toBe(0);
    });
  });

  it("刪除乘車連同隨乘車登記的造訪一起軟刪除，復原後回來", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      const ride = await mustAsUser(c, USER_A, () => recordRide(c, f, ["m1", "m2"], [USER_A]));
      await mustAsUser(c, USER_B, () =>
        c.query(`select journal.set_ride_deleted($1, true)`, [ride]),
      );
      expect((await stationStatus(c, f, USER_A, [USER_A], "any")).size).toBe(0);
      await mustAsUser(c, USER_A, () =>
        c.query(`select journal.set_ride_deleted($1, false)`, [ride]),
      );
      const s = await stationStatus(c, f, USER_A, [USER_A], "any");
      expect([s.get("m1")?.status, s.get("m2")?.status]).toEqual(["unlocked", "unlocked"]);
      const byC = await asUser(c, USER_C, () =>
        c.query(`select journal.set_ride_deleted($1, true)`, [ride]),
      );
      expect(byC.ok).toBe(false);
    });
  });

  it("修改乘車參與者與選填欄位", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      const ride = await mustAsUser(c, USER_A, () => recordRide(c, f, ["m1", "m2"], BOTH));
      await mustAsUser(c, USER_A, () =>
        c.query(
          `select journal.update_ride($1, '2026-02-01', 'month', $2::uuid[], '123', '區間車', '')`,
          [ride, [USER_A]],
        ),
      );
      const { rows } = await c.query(
        `select date_precision, train_no, train_type, note from journal.train_rides where id = $1`,
        [ride],
      );
      expect(rows[0]).toEqual({
        date_precision: "month",
        train_no: "123",
        train_type: "區間車",
        note: null,
      });
      const { rows: p } = await c.query(
        `select user_id from journal.ride_participants where ride_id = $1`,
        [ride],
      );
      expect(p.map((r) => r.user_id)).toEqual([USER_A]);
    });
  });
});
