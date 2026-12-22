#!/usr/bin/env bash
# 匯出私人資料備份（D-17）：auth.users、auth.identities 與 journal 全部資料（只有資料，結構由 migration 重建）。
# 輸出一個 gzip 壓縮的 SQL 檔，還原時在單一交易內載入，失敗即全部回復。
# 本檔只負責匯出；加密與上傳在 .github/workflows/db-backup.yml。輸出檔含私人資料，絕不可提交到 Git。
#
# 用法：bash scripts/db/backup-journal.sh <資料庫連線字串> <輸出檔.sql.gz>
# 環境變數 PG_DUMP 可指定 pg_dump 指令（預設 pg_dump；版本須不低於資料庫版本，Supabase 為 PostgreSQL 17）。
set -euo pipefail

if [ "$#" -ne 2 ]; then
  echo "用法：bash scripts/db/backup-journal.sh <資料庫連線字串> <輸出檔.sql.gz>" >&2
  exit 2
fi
db_url=$1
out=$2
read -r -a pg_dump_cmd <<< "${PG_DUMP:-pg_dump}"
# 注意：pg_dump 同時有 --table 與 --schema 時會忽略 --schema，所以 journal 也用 --table 的萬用字元指定。

tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT

"${pg_dump_cmd[@]}" "$db_url" \
  --data-only \
  --no-owner \
  --no-privileges \
  --table=auth.users \
  --table=auth.identities \
  --table='journal.*' \
  > "$tmp"

{
  echo "-- 我們的鐵道日記：私人資料備份（scripts/db/backup-journal.sh 產生）"
  echo "-- 還原前資料庫須已套用 supabase/migrations，且沒有任何使用者與私人資料。"
  echo "begin;"
  echo "set session_replication_role = replica; -- 暫停外鍵與 trigger 檢查（pg_dump 依表名排序，不依外鍵順序）"
  # pg_dump 16.10＋ 會加上 \restrict 指令，較舊的 psql 無法解讀，移除不影響內容
  grep -v -E '^\\(un)?restrict ' "$tmp"
  echo "set session_replication_role = origin;"
  echo "commit;"
} | gzip -9 > "$out"
