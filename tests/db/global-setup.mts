// 資料庫測試前，從空白狀態重建拋棄式資料庫並重複一次（驗收 2-1：可重複套用）。
import { assertDisposableDatabase, connect } from "../../scripts/db/connection.mts";
import { resetDatabase } from "../../scripts/db/reset.mts";

export default async function setup(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("資料庫測試需要 DATABASE_URL（本機：npm run db:local -- start）");
  assertDisposableDatabase(url);
  for (let i = 0; i < 2; i++) {
    const client = await connect(url);
    try {
      await client.query("begin");
      await resetDatabase(client);
      await client.query("commit");
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally {
      await client.end();
    }
  }
}
