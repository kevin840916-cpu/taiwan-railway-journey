// Phase 4 權限測試（驗收 4-2～4-6；docs/SECURITY.md §4）。全部在交易內執行並 rollback。
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closeClient, withRollback } from "./helpers.mts";
import {
  USER_A,
  USER_B,
  USER_C,
  asUser,
  createJournalFixture,
  insertRide,
  insertVisit,
  mustAsUser,
  tokenHash,
  type JournalFixture,
} from "./journal-fixture.mts";
import type pg from "pg";

afterAll(closeClient);

async function journalTables(c: pg.ClientBase): Promise<string[]> {
  const { rows } = await c.query<{ tablename: string }>(
    `select tablename from pg_tables where schemaname = 'journal' order by tablename`,
  );
  return rows.map((r) => r.tablename);
}

/** A 在空間內建立每一種紀錄，讓每張表都有資料可供 C 嘗試存取。 */
async function seedEveryTable(c: pg.ClientBase, f: JournalFixture): Promise<void> {
  await mustAsUser(c, USER_A, async () => {
    const {
      rows: [trip],
    } = await c.query<{ id: string }>(
      `insert into journal.trips (workspace_id, title) values ($1, '虛構旅行') returning id`,
      [f.ws],
    );
    await c.query(
      `insert into journal.trip_participants (trip_id, workspace_id, user_id) values ($1, $2, $3)`,
      [trip!.id, f.ws, USER_A],
    );
    await insertVisit(c, f, { station: "m1", participants: [USER_A, USER_B] });
    await insertRide(c, f, ["m1", "m2", "m3"], [USER_A]);
    await c.query(
      `insert into journal.workspace_invitations (workspace_id, token_hash, invited_by, expires_at)
       values ($1, $2, $3, now() + interval '7 days')`,
      [f.ws, tokenHash(randomUUID()), USER_A],
    );
  });
}

describe("journal 權限（RLS）", () => {
  it("每張 journal 表都啟用並強制 RLS、有政策，且 anon 沒有任何權限", async () => {
    await withRollback(async (c) => {
      const { rows } = await c.query<{
        tablename: string;
        rls: boolean;
        force: boolean;
        policies: string;
        anon: boolean;
      }>(
        `select t.tablename,
                cl.relrowsecurity as rls, cl.relforcerowsecurity as force,
                (select count(*) from pg_policies p where p.schemaname = 'journal' and p.tablename = t.tablename) as policies,
                (has_table_privilege('anon', format('journal.%I', t.tablename), 'select')
                 or has_table_privilege('anon', format('journal.%I', t.tablename), 'insert')
                 or has_table_privilege('anon', format('journal.%I', t.tablename), 'update')
                 or has_table_privilege('anon', format('journal.%I', t.tablename), 'delete')) as anon
           from pg_tables t
           join pg_class cl on cl.relname = t.tablename
           join pg_namespace n on n.oid = cl.relnamespace and n.nspname = 'journal'
          where t.schemaname = 'journal'`,
      );
      expect(rows.length).toBeGreaterThanOrEqual(11);
      for (const r of rows) {
        expect({ table: r.tablename, rls: r.rls, force: r.force }).toEqual({
          table: r.tablename,
          rls: true,
          force: true,
        });
        expect(Number(r.policies), r.tablename).toBeGreaterThan(0);
        expect(r.anon, r.tablename).toBe(false);
      }
    });
  });

  it("4-2：非成員 C 讀不到、改不到、刪不到 A 空間的任何一列（自動列舉所有表）", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      await seedEveryTable(c, f);
      const tables = await journalTables(c);

      for (const t of tables) {
        // 以 postgres 確認 A 空間在這張表確實有資料，才有測試意義。
        const wsColumn = t === "workspaces" ? "id" : t === "profiles" ? null : "workspace_id";
        const where =
          wsColumn === null ? `id in ('${USER_A}', '${USER_B}')` : `${wsColumn} = '${f.ws}'`;
        const { rows: owned } = await c.query<{ n: string }>(
          `select count(*) as n from journal.${t} where ${where}`,
        );
        expect(Number(owned[0]!.n), `${t} 應有 A 空間的資料`).toBeGreaterThan(0);

        const read = await mustAsUser(
          c,
          USER_C,
          async () =>
            (await c.query<{ n: string }>(`select count(*) as n from journal.${t} where ${where}`))
              .rows[0]!.n,
        );
        expect(Number(read), `C 讀 ${t}`).toBe(0);

        const del = await asUser(
          c,
          USER_C,
          async () => (await c.query(`delete from journal.${t} where ${where}`)).rowCount,
        );
        // 沒有 DELETE 權限的表直接被拒；有權限的表因 RLS 影響 0 列。
        if (del.ok) expect(del.value, `C 刪 ${t}`).toBe(0);

        const { rows: still } = await c.query<{ n: string }>(
          `select count(*) as n from journal.${t} where ${where}`,
        );
        expect(still[0]!.n, `${t} 資料仍在`).toBe(owned[0]!.n);
      }

      // UPDATE：C 改 A 的造訪、空間名稱、成員顏色，全部影響 0 列或被拒。
      for (const sql of [
        `update journal.station_visits set note = 'x' where workspace_id = '${f.ws}'`,
        `update journal.workspaces set name = 'x' where id = '${f.ws}'`,
        `update journal.workspace_members set member_color = '#000000' where workspace_id = '${f.ws}'`,
        `update journal.profiles set display_name = 'x' where id = '${USER_A}'`,
      ]) {
        const res = await asUser(c, USER_C, async () => (await c.query(sql)).rowCount);
        if (res.ok) expect(res.value, sql).toBe(0);
      }

      // INSERT：C 對 A 空間新增紀錄被拒。
      const visit = await asUser(c, USER_C, async () =>
        c.query(
          `insert into journal.station_visits (workspace_id, station_id, site_id, visited_on, date_precision)
           values ($1, $2, $3, '2026-01-01', 'day')`,
          [f.ws, f.station.m1, f.site.m1],
        ),
      );
      expect(visit.ok).toBe(false);
      const invite = await asUser(c, USER_C, async () =>
        c.query(
          `insert into journal.workspace_invitations (workspace_id, token_hash, invited_by, expires_at)
           values ($1, $2, $3, now() + interval '1 day')`,
          [f.ws, tokenHash("c-try"), USER_C],
        ),
      );
      expect(invite.ok).toBe(false);
    });
  });

  it("未登入（anon）對 journal 任何表都沒有權限", async () => {
    await withRollback(async (c) => {
      await createJournalFixture(c);
      for (const t of await journalTables(c)) {
        const res = await asUser(c, null, async () =>
          c.query(`select 1 from journal.${t} limit 1`),
        );
        expect(res.ok, t).toBe(false);
      }
      const fn = await asUser(c, null, async () =>
        c.query(`select * from journal.station_status($1, $2::uuid[], 'any')`, [
          randomUUID(),
          [USER_A],
        ]),
      );
      expect(fn.ok).toBe(false);
    });
  });

  it("4-3：成員 A、B 可讀寫同一空間的資料", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      const visitId = await mustAsUser(c, USER_A, () =>
        insertVisit(c, f, { station: "m1", participants: [USER_A] }),
      );
      // B 讀得到、改得到、也能自己新增（建立者必須是自己）。
      const seen = await mustAsUser(
        c,
        USER_B,
        async () =>
          (
            await c.query(`update journal.station_visits set note = 'B 補的心得' where id = $1`, [
              visitId,
            ])
          ).rowCount,
      );
      expect(seen).toBe(1);
      await mustAsUser(c, USER_B, () =>
        insertVisit(c, f, { station: "m2", participants: [USER_B] }),
      );
      // B 不能冒用 A 當建立者。
      const forged = await asUser(c, USER_B, async () =>
        c.query(
          `insert into journal.station_visits (workspace_id, station_id, site_id, visited_on, date_precision, created_by)
           values ($1, $2, $3, '2026-01-01', 'day', $4)`,
          [f.ws, f.station.m3, f.site.m3, USER_A],
        ),
      );
      expect(forged.ok).toBe(false);
      // 紀錄不可改掛到其他空間。
      const moved = await asUser(c, USER_A, async () =>
        c.query(`update journal.station_visits set workspace_id = $1 where id = $2`, [
          f.wsC,
          visitId,
        ]),
      );
      expect(moved.ok).toBe(false);
      // 成員可讀同空間成員的 profile，讀不到 C。
      const names = await mustAsUser(
        c,
        USER_B,
        async () =>
          (
            await c.query<{ display_name: string }>(
              `select display_name from journal.profiles order by display_name`,
            )
          ).rows,
      );
      expect(names.map((n) => n.display_name)).toEqual(["虛構 A", "虛構 B"]);
    });
  });

  it("4-4：邀請只有 owner 能建立；過期、已使用、已撤銷都無法加入；只存雜湊", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      // 成員 B（非 owner）不能建立邀請。
      const byB = await asUser(c, USER_B, async () =>
        c.query(
          `insert into journal.workspace_invitations (workspace_id, token_hash, invited_by, expires_at)
           values ($1, $2, $3, now() + interval '1 day')`,
          [f.ws, tokenHash("b"), USER_B],
        ),
      );
      expect(byB.ok).toBe(false);
      // token 欄位只接受 64 位十六進位雜湊，不接受原始 token。
      const raw = await asUser(c, USER_A, async () =>
        c.query(
          `insert into journal.workspace_invitations (workspace_id, token_hash, invited_by, expires_at)
           values ($1, 'raw-token-not-hash', $2, now() + interval '1 day')`,
          [f.ws, USER_A],
        ),
      );
      expect(raw.ok).toBe(false);

      const newUser = randomUUID();
      await c.query(`insert into auth.users (id, email) values ($1, 'new@example.test')`, [
        newUser,
      ]);
      const make = async (token: string, extra: string) =>
        mustAsUser(c, USER_A, async () =>
          c.query(
            `insert into journal.workspace_invitations (workspace_id, token_hash, invited_by, expires_at)
             values ($1, $2, $3, ${extra})`,
            [f.ws, tokenHash(token), USER_A],
          ),
        );
      // 以伺服器端 service_role 接受邀請；回傳 "ok" 或錯誤訊息。
      const accept = async (token: string, user = newUser): Promise<string> => {
        await c.query("savepoint acc");
        try {
          await c.query("set local role service_role");
          await c.query(`select journal.accept_invitation($1, $2, '新成員')`, [
            tokenHash(token),
            user,
          ]);
          await c.query("release savepoint acc");
          await c.query("reset role");
          return "ok";
        } catch (error) {
          await c.query("rollback to savepoint acc");
          await c.query("reset role");
          return (error as Error).message;
        }
      };

      // 過期：先建立有效邀請，再以 postgres 把期限改到過去（模擬時間經過）。
      await make("expired", "now() + interval '1 day'");
      await c.query(
        `update journal.workspace_invitations
            set created_at = now() - interval '9 days', expires_at = now() - interval '1 day'
          where token_hash = $1`,
        [tokenHash("expired")],
      );
      expect(await accept("expired")).toContain("已過期");

      await make("revoked", "now() + interval '1 day'");
      await mustAsUser(c, USER_A, async () =>
        c.query(
          `update journal.workspace_invitations set revoked_at = now() where token_hash = $1`,
          [tokenHash("revoked")],
        ),
      );
      expect(await accept("revoked")).toContain("已撤銷");
      expect(await accept("never-issued")).toContain("無效");

      await make("good", "now() + interval '1 day'");
      expect(await accept("good")).toBe("ok");
      // 已使用：同一連結第二次（換另一個帳號）無法加入。
      const other = randomUUID();
      await c.query(`insert into auth.users (id, email) values ($1, 'other@example.test')`, [
        other,
      ]);
      expect(await accept("good", other)).toContain("已使用");

      // 一般登入使用者不能直接呼叫接受邀請（只限伺服器端 service_role）。
      await make("direct", "now() + interval '1 day'");
      const direct = await asUser(c, other, async () =>
        c.query(`select journal.accept_invitation($1, $2, 'x')`, [tokenHash("direct"), other]),
      );
      expect(direct.ok).toBe(false);

      // 資料庫只存雜湊：任何欄位都找不到原始 token。
      const { rows } = await c.query(
        `select * from journal.workspace_invitations where token_hash = $1`,
        [tokenHash("good")],
      );
      expect(JSON.stringify(rows)).not.toContain('"good"');
    });
  });

  it("4-5：未受邀的登入帳號沒有任何空間，也讀不到資料", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      await seedEveryTable(c, f);
      const stranger = randomUUID();
      await c.query(`insert into auth.users (id, email) values ($1, 'stranger@example.test')`, [
        stranger,
      ]);
      const counts = await mustAsUser(c, stranger, async () => {
        const out: Record<string, number> = {};
        for (const t of await journalTables(c)) {
          out[t] = Number(
            (await c.query<{ n: string }>(`select count(*) as n from journal.${t}`)).rows[0]!.n,
          );
        }
        return out;
      });
      expect(Object.values(counts).every((n) => n === 0)).toBe(true);
      // 不能自行建立 profile 或空間（只有伺服器端初始化與接受邀請）。
      const self = await asUser(c, stranger, async () =>
        c.query(`insert into journal.profiles (id, display_name) values ($1, '自己')`, [stranger]),
      );
      expect(self.ok).toBe(false);
      const ws = await asUser(c, stranger, async () =>
        c.query(`insert into journal.workspaces (name, created_by) values ('自建', $1)`, [
          stranger,
        ]),
      );
      expect(ws.ok).toBe(false);
    });
  });

  it("4-6：參與者必須是空間成員，且每筆紀錄至少 1 位參與者", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      const withC = await asUser(c, USER_A, () =>
        insertVisit(c, f, { station: "m1", participants: [USER_C] }),
      );
      expect(withC.ok).toBe(false);
      const none = await asUser(c, USER_A, () =>
        insertVisit(c, f, { station: "m1", participants: [] }),
      );
      expect(none.ok).toBe(false);
      expect(none.ok ? "" : none.error).toContain("至少要有 1 位參與者");
      // 移除最後一位參與者也不行。
      const id = await mustAsUser(c, USER_A, () =>
        insertVisit(c, f, { station: "m1", participants: [USER_A] }),
      );
      const removeLast = await asUser(c, USER_A, async () =>
        c.query(`delete from journal.visit_participants where visit_id = $1`, [id]),
      );
      expect(removeLast.ok).toBe(false);
      // 刪除整筆造訪時參與者一起刪除，不觸發檢查。
      const deleteVisit = await asUser(c, USER_A, async () =>
        c.query(`delete from journal.station_visits where id = $1`, [id]),
      );
      expect(deleteVisit.ok).toBe(true);
    });
  });

  it("造訪的站址必須屬於該車站", async () => {
    await withRollback(async (c) => {
      const f = await createJournalFixture(c);
      const wrong = await asUser(c, USER_A, () =>
        insertVisit(c, f, { station: "m1", site: f.site.m2, participants: [USER_A] }),
      );
      expect(wrong.ok ? "" : wrong.error).toContain("站址必須屬於該車站");
    });
  });
});
