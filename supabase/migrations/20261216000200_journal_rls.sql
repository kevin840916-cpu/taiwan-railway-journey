-- Phase 4｜journal 權限與 RLS（docs/SECURITY.md §4；驗收 4-2～4-6）
-- - anon：對 journal 無任何權限（網站沒有公開資料）。
-- - authenticated：只能存取自己所屬共享空間的資料（RLS FORCE；沒有政策 = 拒絕）。
-- - service_role：伺服器端初始化、接受邀請等特權操作（BYPASSRLS）。
-- - 帳號、空間、成員只能由 service_role 建立；邀請只有 owner 能建立與撤銷。
-- - 之後新增的 journal 表必須自行啟用 RLS 與政策；tests/db/journal-rls.test.ts 會列舉所有表檢查。
-- 回滾：drop policy、revoke 權限、drop function。

-- ===== 輔助函式（security definer：查成員表時不受呼叫者的 RLS 影響） =====

create or replace function journal.is_workspace_member(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from journal.workspace_members m
     where m.workspace_id = ws and m.user_id = (select auth.uid())
  );
$$;

create or replace function journal.is_workspace_owner(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from journal.workspace_members m
     where m.workspace_id = ws and m.user_id = (select auth.uid()) and m.role = 'owner'
  );
$$;

-- 與目前使用者在同一個空間的成員（含自己），供 profiles 讀取政策使用。
create or replace function journal.shares_workspace_with(other uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from journal.workspace_members me
      join journal.workspace_members them on them.workspace_id = me.workspace_id
     where me.user_id = (select auth.uid()) and them.user_id = other
  );
$$;

revoke all on function journal.is_workspace_member(uuid) from public, anon;
revoke all on function journal.is_workspace_owner(uuid) from public, anon;
revoke all on function journal.shares_workspace_with(uuid) from public, anon;
grant execute on function journal.is_workspace_member(uuid) to authenticated, service_role;
grant execute on function journal.is_workspace_owner(uuid) to authenticated, service_role;
grant execute on function journal.shares_workspace_with(uuid) to authenticated, service_role;

-- trigger 與內部函式不開放直接呼叫（trigger 觸發不需要 EXECUTE 權限）。
revoke all on function journal.touch_updated_at() from public, anon, authenticated;
revoke all on function journal.prevent_owner_change() from public, anon, authenticated;
-- check_ride_path 由 trigger 內以一般函式呼叫，呼叫者需要 EXECUTE（只做檢查，不讀寫其他資料）。
revoke all on function journal.check_ride_path(uuid) from public, anon;
grant execute on function journal.check_ride_path(uuid) to authenticated, service_role;
revoke all on function journal.check_ride_path_trigger() from public, anon, authenticated;
revoke all on function journal.check_ride_stations() from public, anon, authenticated;
revoke all on function journal.check_visit_site() from public, anon, authenticated;
revoke all on function journal.require_participants() from public, anon, authenticated;

-- ===== schema 與表權限 =====

revoke all on schema journal from public, anon;
revoke all on all tables in schema journal from public, anon, authenticated;
grant usage on schema journal to authenticated, service_role;
grant select, insert, update, delete on all tables in schema journal to service_role;

alter default privileges in schema journal revoke all on tables from public, anon;
alter default privileges in schema journal grant select, insert, update, delete on tables to service_role;
alter default privileges in schema journal revoke execute on functions from public;

-- 帳號與空間：使用者只能讀，以及修改少數自己的欄位。
grant select on journal.profiles to authenticated;
grant update (display_name, preferences) on journal.profiles to authenticated;
grant select on journal.workspaces to authenticated;
grant update (name) on journal.workspaces to authenticated;
grant select on journal.workspace_members to authenticated;
grant update (member_color) on journal.workspace_members to authenticated;
grant select, insert, delete on journal.workspace_invitations to authenticated;
grant update (revoked_at) on journal.workspace_invitations to authenticated;

-- 紀錄：成員可完整讀寫（兩人共同維護，SECURITY §4.3）。
grant select, insert, update, delete on
  journal.trips, journal.trip_participants,
  journal.station_visits, journal.visit_participants,
  journal.train_rides, journal.ride_segments, journal.ride_participants
  to authenticated;

-- ===== RLS：全部啟用並 FORCE =====

do $$
declare
  t text;
begin
  for t in select tablename from pg_tables where schemaname = 'journal' loop
    execute format('alter table journal.%I enable row level security', t);
    execute format('alter table journal.%I force row level security', t);
  end loop;
end
$$;

-- profiles：可讀自己與同空間成員；只能改自己。
create policy profiles_select on journal.profiles
  for select to authenticated
  using (id = (select auth.uid()) or journal.shares_workspace_with(id));
create policy profiles_update on journal.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- workspaces：成員可讀；owner 可改名稱。
create policy workspaces_select on journal.workspaces
  for select to authenticated
  using (journal.is_workspace_member(id));
create policy workspaces_update on journal.workspaces
  for update to authenticated
  using (journal.is_workspace_owner(id))
  with check (journal.is_workspace_owner(id));

-- workspace_members：成員可讀同空間成員；只能改自己的顏色。
create policy workspace_members_select on journal.workspace_members
  for select to authenticated
  using (journal.is_workspace_member(workspace_id));
create policy workspace_members_update on journal.workspace_members
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- workspace_invitations：只有 owner 可讀、建立、撤銷、刪除；接受邀請只經 service_role。
create policy workspace_invitations_select on journal.workspace_invitations
  for select to authenticated
  using (journal.is_workspace_owner(workspace_id));
create policy workspace_invitations_insert on journal.workspace_invitations
  for insert to authenticated
  with check (
    journal.is_workspace_owner(workspace_id)
    and invited_by = (select auth.uid())
    and accepted_by is null and accepted_at is null and revoked_at is null
  );
create policy workspace_invitations_update on journal.workspace_invitations
  for update to authenticated
  using (journal.is_workspace_owner(workspace_id) and accepted_at is null)
  with check (journal.is_workspace_owner(workspace_id));
create policy workspace_invitations_delete on journal.workspace_invitations
  for delete to authenticated
  using (journal.is_workspace_owner(workspace_id));

-- 有 created_by 的紀錄主表：成員可讀寫；新增時建立者必須是自己（SECURITY §4.3 範本）。
do $$
declare
  t text;
begin
  foreach t in array array['trips', 'station_visits', 'train_rides'] loop
    execute format(
      'create policy %I on journal.%I for select to authenticated
         using (journal.is_workspace_member(workspace_id))', t || '_select', t);
    execute format(
      'create policy %I on journal.%I for insert to authenticated
         with check (journal.is_workspace_member(workspace_id) and created_by = (select auth.uid()))',
      t || '_insert', t);
    execute format(
      'create policy %I on journal.%I for update to authenticated
         using (journal.is_workspace_member(workspace_id))
         with check (journal.is_workspace_member(workspace_id))', t || '_update', t);
    execute format(
      'create policy %I on journal.%I for delete to authenticated
         using (journal.is_workspace_member(workspace_id))', t || '_delete', t);
  end loop;
end
$$;

-- 依附表（參與者、乘車路段）：成員可讀寫。參與者是否為成員另由複合外鍵保證。
do $$
declare
  t text;
begin
  foreach t in array array['trip_participants', 'visit_participants', 'ride_participants', 'ride_segments'] loop
    execute format(
      'create policy %I on journal.%I for select to authenticated
         using (journal.is_workspace_member(workspace_id))', t || '_select', t);
    execute format(
      'create policy %I on journal.%I for insert to authenticated
         with check (journal.is_workspace_member(workspace_id))', t || '_insert', t);
    execute format(
      'create policy %I on journal.%I for update to authenticated
         using (journal.is_workspace_member(workspace_id))
         with check (journal.is_workspace_member(workspace_id))', t || '_update', t);
    execute format(
      'create policy %I on journal.%I for delete to authenticated
         using (journal.is_workspace_member(workspace_id))', t || '_delete', t);
  end loop;
end
$$;
