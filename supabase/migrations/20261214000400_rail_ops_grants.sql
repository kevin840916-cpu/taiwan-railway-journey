-- Phase 2A｜rail／ops 權限（docs/SECURITY.md §4；驗收 2-2）
-- - rail：authenticated 只能 SELECT（RLS policy）；anon 無任何權限；寫入只經 service_role（匯入程序）。
-- - ops：不授權給任何 API 角色（anon、authenticated），只有 service_role 可讀寫；
--   Supabase 專案的 API「Exposed schemas」不得加入 ops。
-- - 資料來源頁需要的公開欄位改由版控種子檔提供（D-41），不開放 ops 給 API。
-- 回滾：revoke 對應權限並 drop policy。

-- ===== rail =====
revoke all on schema rail from public, anon;
revoke all on all tables in schema rail from public, anon, authenticated;
grant usage on schema rail to authenticated, service_role;
grant select on all tables in schema rail to authenticated;
grant select, insert, update, delete on all tables in schema rail to service_role;

-- 之後新增的 rail 表沿用相同預設（由 migration 執行者建立的表）
alter default privileges in schema rail revoke all on tables from public, anon;
alter default privileges in schema rail grant select on tables to authenticated;
alter default privileges in schema rail grant select, insert, update, delete on tables to service_role;
alter default privileges in schema rail revoke execute on functions from public;

-- RLS：即使誤授權寫入，也只有 SELECT policy；service_role 具 BYPASSRLS。
do $$
declare
  t text;
begin
  for t in select tablename from pg_tables where schemaname = 'rail' loop
    execute format('alter table rail.%I enable row level security', t);
    execute format(
      'create policy %I on rail.%I for select to authenticated using (true)',
      t || '_select_authenticated', t
    );
  end loop;
end
$$;

-- ===== ops =====
revoke all on schema ops from public, anon, authenticated;
revoke all on all tables in schema ops from public, anon, authenticated;
grant usage on schema ops to service_role;
grant select, insert, update, delete on all tables in schema ops to service_role;

alter default privileges in schema ops revoke all on tables from public, anon, authenticated;
alter default privileges in schema ops grant select, insert, update, delete on tables to service_role;
alter default privileges in schema ops revoke execute on functions from public;

-- ops 也啟用 RLS 且不建立任何 policy：萬一 schema 被誤加入 API，API 角色仍讀不到任何列。
do $$
declare
  t text;
begin
  for t in select tablename from pg_tables where schemaname = 'ops' loop
    execute format('alter table ops.%I enable row level security', t);
  end loop;
end
$$;
