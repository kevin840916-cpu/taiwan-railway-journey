#!/usr/bin/env bash
# 在 Claude Code 雲端容器內啟動「拋棄式」PostgreSQL 16 + PostGIS，僅供開發與測試（Phase 2A，D-40）。
# - 不連線任何雲端服務；資料目錄在暫存區，刪除即可重建。
# - 需要容器內已安裝 postgresql-16 與 postgresql-16-postgis-3（apt）。
# - CI 不使用本腳本，改用 GitHub Actions 的 postgis/postgis service container。
#
# 用法：
#   bash scripts/db/local-pg.sh start   # 啟動（不存在則初始化），並印出 DATABASE_URL
#   bash scripts/db/local-pg.sh stop
#   bash scripts/db/local-pg.sh status
#   bash scripts/db/local-pg.sh destroy # 停止並刪除資料目錄
set -euo pipefail

PGBIN="${PGBIN:-/usr/lib/postgresql/16/bin}"
PGPORT="${LOCAL_PG_PORT:-54329}"
PGDATA_DIR="${LOCAL_PG_DATA:-${TMPDIR:-/tmp}/trj-pgdata}"
SOCKET_DIR="${LOCAL_PG_SOCKET:-${TMPDIR:-/tmp}}"
DB_URL="postgres://postgres@127.0.0.1:${PGPORT}/postgres"

# initdb 與 postgres 不可用 root 執行；容器內以 postgres 系統帳號執行。
run_pg() {
  if [ "$(id -u)" = "0" ]; then
    runuser -u postgres -- "$@"
  else
    "$@"
  fi
}

case "${1:-}" in
  start)
    if [ ! -x "${PGBIN}/initdb" ]; then
      echo "找不到 ${PGBIN}/initdb。請先安裝 PostgreSQL 16 與 PostGIS（apt-get install postgresql-16-postgis-3）。" >&2
      exit 1
    fi
    if [ ! -f "${PGDATA_DIR}/PG_VERSION" ]; then
      mkdir -p "${PGDATA_DIR}"
      [ "$(id -u)" = "0" ] && chown postgres:postgres "${PGDATA_DIR}"
      # trust 驗證只綁定 127.0.0.1，僅供拋棄式本機測試。
      run_pg "${PGBIN}/initdb" -D "${PGDATA_DIR}" -U postgres --auth=trust --encoding=UTF8 --locale=C.UTF-8 >/dev/null
    fi
    if run_pg "${PGBIN}/pg_ctl" -D "${PGDATA_DIR}" status >/dev/null 2>&1; then
      echo "已在執行中。"
    else
      run_pg "${PGBIN}/pg_ctl" -D "${PGDATA_DIR}" -l "${PGDATA_DIR}/server.log" -w \
        -o "-p ${PGPORT} -k ${SOCKET_DIR} -c listen_addresses=127.0.0.1 -c timezone=Asia/Taipei" start >/dev/null
      echo "已啟動。"
    fi
    echo "DATABASE_URL=${DB_URL}"
    ;;
  stop)
    run_pg "${PGBIN}/pg_ctl" -D "${PGDATA_DIR}" -w stop >/dev/null && echo "已停止。"
    ;;
  status)
    run_pg "${PGBIN}/pg_ctl" -D "${PGDATA_DIR}" status || true
    echo "DATABASE_URL=${DB_URL}"
    ;;
  destroy)
    run_pg "${PGBIN}/pg_ctl" -D "${PGDATA_DIR}" -w stop >/dev/null 2>&1 || true
    rm -rf "${PGDATA_DIR}"
    echo "已刪除 ${PGDATA_DIR}。"
    ;;
  *)
    echo "用法：$0 {start|stop|status|destroy}" >&2
    exit 2
    ;;
esac
