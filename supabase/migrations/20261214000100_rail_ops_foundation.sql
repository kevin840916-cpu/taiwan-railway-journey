-- Phase 2A｜rail／ops 基礎：extensions、schema、updated_at 共用 trigger
-- 規格：docs/DATABASE.md §1、§10；權限見 20261214000400_rail_ops_grants.sql
-- 回滾：drop schema rail cascade; drop schema ops cascade;（此時尚無私人資料引用主資料）

-- PostGIS 安裝後無法搬移 schema；若已裝在 extensions 以外（例如 Supabase 後台啟用到 public，
-- 或 postgis/postgis 映像檔預裝），後續的 extensions.geography 會找不到。在此先明確停下。
do $$
declare
  current_schema_name text;
begin
  select n.nspname into current_schema_name
  from pg_extension e
  join pg_namespace n on n.oid = e.extnamespace
  where e.extname = 'postgis';

  if current_schema_name is not null and current_schema_name <> 'extensions' then
    raise exception 'PostGIS 已安裝在 schema "%"，本專案要求安裝在 "extensions"。請先移除該資料庫中的 PostGIS（確認沒有其他資料依賴它）後再套用 migration。', current_schema_name;
  end if;
end;
$$;

create extension if not exists postgis with schema extensions;
create extension if not exists pg_trgm with schema extensions;

create schema if not exists rail;
comment on schema rail is '鐵道主資料（業者、系統、路線、車站、站址、路段、線型）。只由匯入程序寫入，已登入者唯讀。';

create schema if not exists ops;
comment on schema ops is '資料維護（資料來源、匯入批次、來源紀錄、修訂審核）。不透過 API 暴露。';

-- 共用：自動維護 updated_at。search_path 設為空字串以符合 Supabase 安全建議。
create or replace function rail.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function rail.touch_updated_at() from public;
