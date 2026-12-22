// 從空白狀態重建本機／CI 拋棄式資料庫（驗收 2-1）：
//   1. 移除 journal、rail、ops schema（auth 替身保留，由 bootstrap 冪等建立）
//   2. 套用 scripts/db/bootstrap-local.sql（模擬 Supabase 內建角色；Supabase 專案不需要）
//   3. 依檔名順序套用 supabase/migrations/*.sql
//   4. 套用系統種子（資料來源、業者、系統）
// 只允許本機主機名稱（assertDisposableDatabase），避免誤刪雲端資料庫。
// 用法：DATABASE_URL=... node scripts/db/reset.mts
import { readdir, readFile } from "node:fs/promises";
import type pg from "pg";
import { assertDisposableDatabase, connect, requireDatabaseUrl } from "./connection.mts";
import { seedSystem } from "./seed-system.mts";

const ROOT = new URL("../../", import.meta.url);
const MIGRATIONS_DIR = new URL("supabase/migrations/", ROOT);

export async function listMigrations(): Promise<string[]> {
  const files = await readdir(MIGRATIONS_DIR);
  return files.filter((f) => /^\d{14}_[a-z0-9_]+\.sql$/.test(f)).sort();
}

export async function resetDatabase(client: pg.ClientBase): Promise<string[]> {
  await client.query("drop schema if exists journal cascade");
  await client.query("drop schema if exists rail cascade");
  await client.query("drop schema if exists ops cascade");

  await client.query(await readFile(new URL("scripts/db/bootstrap-local.sql", ROOT), "utf8"));
  // bootstrap 修改的是資料庫預設 search_path，對目前連線另外設定一次
  await client.query(`set search_path = "$user", public, extensions`);

  const applied: string[] = [];
  for (const file of await listMigrations()) {
    const sql = await readFile(new URL(file, MIGRATIONS_DIR), "utf8");
    try {
      await client.query(sql);
    } catch (error) {
      throw new Error(`套用 migration 失敗：${file}\n${(error as Error).message}`);
    }
    applied.push(file);
  }

  await seedSystem(client);
  return applied;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const url = requireDatabaseUrl();
  assertDisposableDatabase(url);
  const client = await connect(url);
  try {
    await client.query("begin");
    const applied = await resetDatabase(client);
    await client.query("commit");
    console.log(`已重建資料庫，套用 ${applied.length} 個 migration：\n- ${applied.join("\n- ")}`);
  } catch (error) {
    await client.query("rollback");
    console.error((error as Error).message);
    process.exitCode = 1;
  } finally {
    await client.end();
  }
}
