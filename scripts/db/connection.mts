// 資料庫連線工具（只給 scripts/ 與 tests/db/ 使用；網站程式不可 import）。
// DATABASE_URL 必須是資料庫管理者（migration 執行者）連線；金鑰與密碼不進 Git。
import pg from "pg";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export function requireDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "缺少 DATABASE_URL。本機可先執行 `bash scripts/db/local-pg.sh start` 取得連線字串。",
    );
  }
  return url;
}

/** 破壞性操作（重建 schema）只允許本機或 CI 的拋棄式資料庫。 */
export function assertDisposableDatabase(url: string): void {
  const host = new URL(url).hostname;
  if (!LOCAL_HOSTS.has(host)) {
    throw new Error(
      `拒絕在非本機資料庫（${host}）執行重建。db:reset 只用於容器內或 CI 的拋棄式資料庫。`,
    );
  }
}

export async function connect(url = requireDatabaseUrl()): Promise<pg.Client> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  return client;
}
