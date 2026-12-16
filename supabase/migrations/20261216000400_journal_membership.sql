-- Phase 4｜建立第一位使用者與接受邀請（docs/SECURITY.md §2；驗收 4-4、4-5）
-- - 兩個函式都只開放給 service_role（伺服器端），在單一交易內完成，避免半套狀態。
-- - security definer：Supabase 的 service_role 沒有 auth.users 的讀取權限，函式以 migration 執行者
--   （postgres，具 BYPASSRLS）身分執行；search_path 設為空，EXECUTE 只授權給 service_role。
-- - Supabase Auth 帳號（auth.users）由伺服器以 admin API 建立後，再呼叫這裡的函式。
-- - 公開註冊關閉：沒有這兩條路徑就不會產生 profile 與成員資格，登入後只會看到 /waiting。
-- 回滾：drop function。

-- 第一位使用者（npm run bootstrap:owner／GitHub Actions bootstrap-owner）。
-- 冪等：同一個使用者已是某空間成員時，直接回傳該空間，不重複建立。
create or replace function journal.bootstrap_owner(p_user_id uuid, p_display_name text, p_workspace_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  ws uuid;
begin
  if not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception '找不到登入帳號' using errcode = 'foreign_key_violation';
  end if;

  select m.workspace_id into ws
    from journal.workspace_members m
   where m.user_id = p_user_id
   order by m.joined_at
   limit 1;
  if ws is not null then
    return ws;
  end if;

  insert into journal.profiles (id, display_name)
  values (p_user_id, p_display_name)
  on conflict (id) do nothing;

  insert into journal.workspaces (name, created_by)
  values (p_workspace_name, p_user_id)
  returning id into ws;

  insert into journal.workspace_members (workspace_id, user_id, role)
  values (ws, p_user_id, 'owner');

  return ws;
end;
$$;

-- 接受邀請：依 token 雜湊找邀請，檢查狀態後把使用者加入空間並標記已使用。
-- 錯誤訊息只區分「無效／已撤銷／已使用／已過期／Email 不符」，不透露空間內容。
create or replace function journal.accept_invitation(p_token_hash text, p_user_id uuid, p_display_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  inv journal.workspace_invitations;
  user_email text;
begin
  select * into inv
    from journal.workspace_invitations i
   where i.token_hash = p_token_hash
   for update;
  if not found then
    raise exception '邀請連結無效' using errcode = 'no_data_found';
  end if;
  if inv.revoked_at is not null then
    raise exception '邀請連結已撤銷' using errcode = 'check_violation';
  end if;
  if inv.accepted_at is not null then
    raise exception '邀請連結已使用' using errcode = 'check_violation';
  end if;
  if inv.expires_at <= now() then
    raise exception '邀請連結已過期' using errcode = 'check_violation';
  end if;

  select u.email into user_email from auth.users u where u.id = p_user_id;
  if not found then
    raise exception '找不到登入帳號' using errcode = 'foreign_key_violation';
  end if;
  if inv.invited_email is not null and lower(inv.invited_email) <> lower(coalesce(user_email, '')) then
    raise exception '這個邀請不是寄給此 Email' using errcode = 'check_violation';
  end if;

  -- A-02：產品上每位使用者只屬於一個共享空間。
  if exists (select 1 from journal.workspace_members m where m.user_id = p_user_id) then
    raise exception '此帳號已加入共享空間' using errcode = 'unique_violation';
  end if;

  insert into journal.profiles (id, display_name)
  values (p_user_id, p_display_name)
  on conflict (id) do nothing;

  insert into journal.workspace_members (workspace_id, user_id, role)
  values (inv.workspace_id, p_user_id, 'member');

  update journal.workspace_invitations
     set accepted_by = p_user_id, accepted_at = now()
   where id = inv.id;

  return inv.workspace_id;
end;
$$;

revoke all on function journal.bootstrap_owner(uuid, text, text) from public, anon, authenticated;
revoke all on function journal.accept_invitation(text, uuid, text) from public, anon, authenticated;
grant execute on function journal.bootstrap_owner(uuid, text, text) to service_role;
grant execute on function journal.accept_invitation(text, uuid, text) to service_role;
