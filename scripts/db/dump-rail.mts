// 匯出鐵道主資料（rail）與匯入紀錄（ops）成 SQL 資料檔，供本機 Supabase、CI 與正式專案載入（D-61）。
// - 只含公開資料（官方開放資料、OSM，授權見 docs/DATA_SOURCES.md）；不含任何 journal 私人資料。
// - 一併匯出 ops：之後在正式資料庫重跑匯入程序時，才能依 source_records 冪等比對，不會重複建立。
// - 需要 pg_dump（PostgreSQL 16 以上）。移除 pg_dump 16.10＋ 的 \restrict 指令，讓較舊的 psql 也能載入。
// 用法：DATABASE_URL=<容器資料庫> npm run db:dump-rail
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { assertDisposableDatabase, requireDatabaseUrl } from "./connection.mts";

const OUTPUT = new URL("../../supabase/data/rail-ops-data.sql.gz", import.meta.url);

const url = requireDatabaseUrl();
assertDisposableDatabase(url); // 只從容器內的資料庫匯出

const dump = spawnSync(
  "pg_dump",
  [
    url,
    "--data-only",
    "--schema=rail",
    "--schema=ops",
    "--no-owner",
    "--no-privileges",
    "--inserts",
    "--rows-per-insert=200",
  ],
  { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 },
);
if (dump.status !== 0) {
  console.error(dump.stderr || "pg_dump 執行失敗");
  process.exit(1);
}

const body = dump.stdout
  .split("\n")
  .filter((line) => !/^\\(un)?restrict /.test(line))
  .join("\n");
const header = [
  "-- 鐵道主資料與匯入紀錄（由 npm run db:dump-rail 產生，請勿手動修改）",
  "-- 載入前資料庫須已套用 supabase/migrations；在單一交易內載入，失敗即全部回復。",
  "begin;",
  "set session_replication_role = replica; -- 暫停外鍵與 trigger 檢查（pg_dump 依表名排序，不依外鍵順序）",
  "",
].join("\n");
const footer = "\nset session_replication_role = origin;\ncommit;\n";
writeFileSync(OUTPUT, gzipSync(header + body + footer, { level: 9 }));
console.log(`已輸出 ${OUTPUT.pathname}`);
