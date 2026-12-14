-- Phase 2A｜rail／ops 基礎：extensions、schema、updated_at 共用 trigger
-- 規格：docs/DATABASE.md §1、§10；權限見 20261214000400_rail_ops_grants.sql
-- 回滾：drop schema rail cascade; drop schema ops cascade;（此時尚無私人資料引用主資料）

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
