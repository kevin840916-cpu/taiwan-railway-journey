// 資料庫測試共用工具：每個測試在交易內執行，結束一律 rollback，不留下任何資料。
import pg from "pg";
import {
  TEST_SOURCE,
  TEST_SOURCE_LOW,
  TEST_SYSTEM,
  TEST_SYSTEM_2,
} from "../fixtures/fictional-network.mts";

export function databaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("資料庫測試需要 DATABASE_URL（npm run db:local -- start）");
  return url;
}

let client: pg.Client | undefined;

export async function getClient(): Promise<pg.Client> {
  if (!client) {
    client = new pg.Client({ connectionString: databaseUrl() });
    await client.connect();
  }
  return client;
}

export async function closeClient(): Promise<void> {
  await client?.end();
  client = undefined;
}

export async function withRollback<T>(fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const c = await getClient();
  await c.query("begin");
  try {
    return await fn(c);
  } finally {
    await c.query("rollback");
  }
}

/** 在目前交易內建立虛構的測試業者、系統與資料來源。 */
export async function insertTestFixtures(c: pg.ClientBase): Promise<void> {
  await c.query(`insert into rail.operators (code, name_zh) values ('TEST', '虛構測試業者')`);
  await c.query(
    `insert into rail.systems (code, operator_id, name_zh, system_type, stamp_style, sort_order)
     select v.code, o.id, v.name, v.type, v.stamp, 999
       from rail.operators o,
            (values ($1, '虛構測試捷運', 'metro', 'metro'), ($2, '虛構測試鐵路', 'conventional', 'tra'))
              as v(code, name, type, stamp)
      where o.code = 'TEST'`,
    [TEST_SYSTEM, TEST_SYSTEM_2],
  );
  await c.query(
    `insert into ops.data_sources (code, name, license, default_confidence)
     values ($1, '虛構測試來源', '測試用', 'A'), ($2, '虛構低可信度來源', '測試用', 'B')`,
    [TEST_SOURCE, TEST_SOURCE_LOW],
  );
}

/** 以指定角色執行（模擬 Supabase API 角色），用 savepoint 讓錯誤不影響外層交易。 */
export async function asRole<T>(
  c: pg.ClientBase,
  role: "anon" | "authenticated" | "service_role",
  sql: string,
  params: unknown[] = [],
): Promise<{ ok: true; rows: T[] } | { ok: false; error: string }> {
  await c.query("savepoint as_role");
  try {
    await c.query(`set local role ${role}`);
    const res = await c.query(sql, params);
    await c.query("release savepoint as_role");
    await c.query("reset role");
    return { ok: true, rows: res.rows as T[] };
  } catch (error) {
    await c.query("rollback to savepoint as_role");
    await c.query("reset role");
    return { ok: false, error: (error as Error).message };
  }
}

/** 執行一段預期失敗的 SQL，回傳錯誤訊息（savepoint 隔離）。 */
export async function expectSqlError(
  c: pg.ClientBase,
  sql: string,
  params: unknown[] = [],
): Promise<string> {
  await c.query("savepoint expect_error");
  try {
    await c.query(sql, params);
  } catch (error) {
    await c.query("rollback to savepoint expect_error");
    return (error as Error).message;
  }
  await c.query("release savepoint expect_error");
  throw new Error(`預期失敗但成功執行：${sql}`);
}
