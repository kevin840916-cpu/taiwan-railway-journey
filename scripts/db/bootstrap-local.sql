-- 本機／CI 拋棄式 PostgreSQL 的前置設定：模擬 Supabase 平台預先建立的角色與 extensions schema。
-- ⚠️ 只用於非 Supabase 的測試資料庫。Supabase 專案本身已內建這些物件，**不得**當作 migration 套用。
-- 可重複執行（冪等）。

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    -- Supabase 的 service_role 具 BYPASSRLS（僅伺服器端與匯入程序使用）。
    create role service_role nologin noinherit bypassrls;
  end if;
end
$$;

-- Supabase 把 extension 安裝在 extensions schema，並開放 API 角色使用。
create schema if not exists extensions;
grant usage on schema extensions to anon, authenticated, service_role;

-- Supabase 預設 search_path 含 extensions；本機資料庫比照，讓 PostGIS 函式可不加 schema 前綴呼叫。
do $$
begin
  execute format('alter database %I set search_path = "$user", public, extensions', current_database());
end
$$;
