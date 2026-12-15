-- Phase 4｜私人紀錄（journal）核心資料表（docs/DATABASE.md §6.1～6.3）
-- - 帳號與共享空間：profiles、workspaces、workspace_members、workspace_invitations（只存邀請 token 的雜湊）。
-- - 旅行、造訪、乘車：trips、station_visits、train_rides、ride_segments 與三張參與者表。
-- - 同一空間內的關聯一律用 (id, workspace_id) 複合外鍵，資料不可能跨空間掛錯。
-- - 鐵道主資料（rail.*）一律 RESTRICT：主資料更新不得破壞私人紀錄（BR-40）。
-- - D-14：允許上下車同站，但乘車路徑（ride_segments）必須連續，繞一圈至少要經過一個其他車站。
-- - 照片欄位（avatar_media_id、cover_media_id）在 Phase 5 建立 media_assets 時再加入。
-- 權限與 RLS 在 20261216000200_journal_rls.sql。
-- 回滾：drop schema journal cascade（上線前）；上線後只做向前相容的修改。

create schema if not exists journal;

-- ===== 共用 trigger 函式 =====

create or replace function journal.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- 空間與建立者建立後不可變更（避免紀錄被改掛到其他空間或冒名）。
create or replace function journal.prevent_owner_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.workspace_id is distinct from old.workspace_id then
    raise exception '紀錄所屬的共享空間不可變更' using errcode = 'check_violation';
  end if;
  if new.created_by is distinct from old.created_by then
    raise exception '紀錄的建立者不可變更' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

-- ===== 帳號與共享空間 =====

create table journal.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 40),
  preferences jsonb not null default '{}'::jsonb check (jsonb_typeof(preferences) = 'object'),
  deactivated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_touch before update on journal.profiles
  for each row execute function journal.touch_updated_at();

create table journal.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  timezone text not null default 'Asia/Taipei',
  currency text not null default 'TWD' check (currency ~ '^[A-Z]{3}$'),
  created_by uuid not null references journal.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger workspaces_touch before update on journal.workspaces
  for each row execute function journal.touch_updated_at();

create table journal.workspace_members (
  workspace_id uuid not null references journal.workspaces (id) on delete cascade,
  user_id uuid not null references journal.profiles (id) on delete restrict,
  role text not null check (role in ('owner', 'member')),
  member_color text check (member_color ~ '^#[0-9A-Fa-f]{6}$'),
  joined_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create index workspace_members_user_idx on journal.workspace_members (user_id);

create table journal.workspace_invitations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references journal.workspaces (id) on delete cascade,
  -- 只存 sha256 雜湊（小寫十六進位）；邀請連結中的原始 token 不落地（SECURITY §2）。
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  invited_email text check (invited_email is null or invited_email ~ '^[^@\s]+@[^@\s]+$'),
  invited_by uuid not null,
  expires_at timestamptz not null,
  accepted_by uuid references journal.profiles (id) on delete restrict,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (workspace_id, invited_by)
    references journal.workspace_members (workspace_id, user_id) on delete cascade,
  check ((accepted_by is null) = (accepted_at is null)),
  check (expires_at > created_at),
  check (not (accepted_at is not null and revoked_at is not null))
);

create index workspace_invitations_ws_idx on journal.workspace_invitations (workspace_id);

-- ===== 旅行 =====

create table journal.trips (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references journal.workspaces (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  start_on date,
  start_precision text not null default 'unknown'
    check (start_precision in ('day', 'month', 'year', 'unknown')),
  end_on date,
  end_precision text not null default 'unknown'
    check (end_precision in ('day', 'month', 'year', 'unknown')),
  summary text,
  created_by uuid not null default auth.uid() references journal.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, workspace_id),
  check ((start_on is null) = (start_precision = 'unknown')),
  check ((end_on is null) = (end_precision = 'unknown')),
  check (end_on is null or start_on is null or end_on >= start_on)
);

create index trips_ws_start_idx on journal.trips (workspace_id, start_on);

create trigger trips_touch before update on journal.trips
  for each row execute function journal.touch_updated_at();
create trigger trips_guard before update on journal.trips
  for each row execute function journal.prevent_owner_change();

-- ===== 乘車 =====

create table journal.train_rides (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references journal.workspaces (id) on delete cascade,
  trip_id uuid,
  system_id uuid not null references rail.systems (id) on delete restrict,
  line_id uuid references rail.lines (id) on delete restrict,
  board_station_id uuid not null references rail.stations (id) on delete restrict,
  alight_station_id uuid not null references rail.stations (id) on delete restrict,
  ride_on date,
  date_precision text not null check (date_precision in ('day', 'month', 'year', 'unknown')),
  depart_at timestamptz,
  arrive_at timestamptz,
  train_no text check (char_length(train_no) <= 20),
  train_type text check (char_length(train_type) <= 40),
  seat_note text,
  note text,
  created_via text not null default 'ride_form' check (created_via in ('ride_form', 'backfill', 'import')),
  created_by uuid not null default auth.uid() references journal.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, workspace_id),
  -- 刪除旅行只清空 trip_id，不影響 workspace_id（PostgreSQL 15＋ 的欄位清單語法）
  foreign key (trip_id, workspace_id)
    references journal.trips (id, workspace_id) on delete set null (trip_id),
  check ((ride_on is null) = (date_precision = 'unknown')),
  check (arrive_at is null or depart_at is null or arrive_at >= depart_at)
  -- D-14：不再限制上下車站不同；路徑連續性由 journal.check_ride_path() 檢查。
);

create index train_rides_ws_on_idx on journal.train_rides (workspace_id, ride_on);
create index train_rides_trip_idx on journal.train_rides (trip_id);

create trigger train_rides_touch before update on journal.train_rides
  for each row execute function journal.touch_updated_at();
create trigger train_rides_guard before update on journal.train_rides
  for each row execute function journal.prevent_owner_change();

create table journal.ride_segments (
  ride_id uuid not null,
  workspace_id uuid not null,
  seq int not null check (seq >= 1),
  segment_id uuid not null references rail.segments (id) on delete restrict,
  direction text not null check (direction in ('a_to_b', 'b_to_a')),
  primary key (ride_id, seq),
  foreign key (ride_id, workspace_id)
    references journal.train_rides (id, workspace_id) on delete cascade
);

create index ride_segments_ws_segment_idx on journal.ride_segments (workspace_id, segment_id);

-- 乘車路徑檢查（延遲到交易結束）：
--   1. 至少 1 段；seq 由 1 起連續。
--   2. 每段都屬於乘車的系統。
--   3. 第 1 段起點 = 上車站，最後一段終點 = 下車站，相鄰兩段首尾相接。
-- 上下車同站時，連續且每段兩端不同的路徑至少 2 段，等於至少經過一個其他車站（D-14）。
create or replace function journal.check_ride_path(p_ride_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  r record;
  s record;
  expected_seq int := 1;
  at_station uuid;
begin
  select id, system_id, board_station_id, alight_station_id
    into r
    from journal.train_rides
   where id = p_ride_id;
  if not found then
    return; -- 乘車已刪除（路段隨之 CASCADE）
  end if;

  at_station := r.board_station_id;
  for s in
    select rs.seq, rs.direction, sg.system_id, sg.station_a_id, sg.station_b_id
      from journal.ride_segments rs
      join rail.segments sg on sg.id = rs.segment_id
     where rs.ride_id = p_ride_id
     order by rs.seq
  loop
    if s.seq <> expected_seq then
      raise exception '乘車路段的順序必須由 1 起連續' using errcode = 'check_violation';
    end if;
    if s.system_id <> r.system_id then
      raise exception '乘車路段必須屬於所選的鐵道系統' using errcode = 'check_violation';
    end if;
    if (case s.direction when 'a_to_b' then s.station_a_id else s.station_b_id end) <> at_station then
      raise exception '乘車路段必須首尾相接，並從上車站出發' using errcode = 'check_violation';
    end if;
    at_station := case s.direction when 'a_to_b' then s.station_b_id else s.station_a_id end;
    expected_seq := expected_seq + 1;
  end loop;

  if expected_seq = 1 then
    raise exception '乘車至少要有一段路徑' using errcode = 'check_violation';
  end if;
  if at_station <> r.alight_station_id then
    raise exception '乘車路徑必須在下車站結束' using errcode = 'check_violation';
  end if;
end;
$$;

create or replace function journal.check_ride_path_trigger()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_table_name = 'train_rides' then
    perform journal.check_ride_path(new.id);
  else
    if tg_op in ('UPDATE', 'DELETE') then
      perform journal.check_ride_path(old.ride_id);
    end if;
    if tg_op in ('INSERT', 'UPDATE') and (tg_op = 'INSERT' or new.ride_id <> old.ride_id) then
      perform journal.check_ride_path(new.ride_id);
    end if;
  end if;
  return null;
end;
$$;

create constraint trigger train_rides_path
  after insert or update of system_id, board_station_id, alight_station_id on journal.train_rides
  deferrable initially deferred
  for each row execute function journal.check_ride_path_trigger();

create constraint trigger ride_segments_path
  after insert or update or delete on journal.ride_segments
  deferrable initially deferred
  for each row execute function journal.check_ride_path_trigger();

-- 上下車站必須屬於乘車的系統（立即檢查，錯誤訊息較清楚）。
create or replace function journal.check_ride_stations()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from rail.stations st
     where st.id in (new.board_station_id, new.alight_station_id)
       and st.system_id <> new.system_id
  ) then
    raise exception '上下車站必須屬於所選的鐵道系統' using errcode = 'check_violation';
  end if;
  if new.line_id is not null and not exists (
    select 1 from rail.lines l where l.id = new.line_id and l.system_id = new.system_id
  ) then
    raise exception '路線必須屬於所選的鐵道系統' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger train_rides_stations
  before insert or update of system_id, line_id, board_station_id, alight_station_id on journal.train_rides
  for each row execute function journal.check_ride_stations();

-- ===== 車站造訪 =====

create table journal.station_visits (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references journal.workspaces (id) on delete cascade,
  trip_id uuid,
  -- A-07：由乘車表單一併建立的上下車站造訪，記錄來源乘車；刪除乘車只清空此欄。
  ride_id uuid,
  station_id uuid not null references rail.stations (id) on delete restrict,
  -- 造訪的站址（BR-33）；必須屬於 station_id。未指定時由應用層依日期與 A-08 決定。
  site_id uuid not null references rail.station_sites (id) on delete restrict,
  visited_on date,
  date_precision text not null check (date_precision in ('day', 'month', 'year', 'unknown')),
  visited_at timestamptz,
  arrival_mode text
    check (arrival_mode in ('train', 'hsr', 'metro', 'car', 'scooter', 'bicycle', 'bus', 'walk', 'other')),
  note text,
  revisit_intent text check (revisit_intent in ('yes', 'maybe', 'no')),
  created_via text not null default 'quick' check (created_via in ('quick', 'ride_form', 'backfill', 'import')),
  created_by uuid not null default auth.uid() references journal.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, workspace_id),
  foreign key (trip_id, workspace_id)
    references journal.trips (id, workspace_id) on delete set null (trip_id),
  foreign key (ride_id, workspace_id)
    references journal.train_rides (id, workspace_id) on delete set null (ride_id),
  check ((visited_on is null) = (date_precision = 'unknown'))
);

create index station_visits_ws_station_idx on journal.station_visits (workspace_id, station_id)
  where deleted_at is null;
create index station_visits_ws_on_idx on journal.station_visits (workspace_id, visited_on);
create index station_visits_trip_idx on journal.station_visits (trip_id);
create index station_visits_ride_idx on journal.station_visits (ride_id);

create trigger station_visits_touch before update on journal.station_visits
  for each row execute function journal.touch_updated_at();
create trigger station_visits_guard before update on journal.station_visits
  for each row execute function journal.prevent_owner_change();

create or replace function journal.check_visit_site()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from rail.station_sites s where s.id = new.site_id and s.station_id = new.station_id
  ) then
    raise exception '造訪的站址必須屬於該車站' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger station_visits_site
  before insert or update of station_id, site_id on journal.station_visits
  for each row execute function journal.check_visit_site();

-- ===== 參與者（DATABASE §6.3） =====
-- 參與者必須是空間成員：(workspace_id, user_id) 複合外鍵指向 workspace_members。

create table journal.trip_participants (
  trip_id uuid not null,
  workspace_id uuid not null,
  user_id uuid not null,
  primary key (trip_id, user_id),
  foreign key (trip_id, workspace_id) references journal.trips (id, workspace_id) on delete cascade,
  foreign key (workspace_id, user_id)
    references journal.workspace_members (workspace_id, user_id) on delete restrict
);

create table journal.visit_participants (
  visit_id uuid not null,
  workspace_id uuid not null,
  user_id uuid not null,
  primary key (visit_id, user_id),
  foreign key (visit_id, workspace_id) references journal.station_visits (id, workspace_id) on delete cascade,
  foreign key (workspace_id, user_id)
    references journal.workspace_members (workspace_id, user_id) on delete restrict
);

create table journal.ride_participants (
  ride_id uuid not null,
  workspace_id uuid not null,
  user_id uuid not null,
  primary key (ride_id, user_id),
  foreign key (ride_id, workspace_id) references journal.train_rides (id, workspace_id) on delete cascade,
  foreign key (workspace_id, user_id)
    references journal.workspace_members (workspace_id, user_id) on delete restrict
);

create index trip_participants_ws_user_idx on journal.trip_participants (workspace_id, user_id);
create index visit_participants_ws_user_idx on journal.visit_participants (workspace_id, user_id);
create index ride_participants_ws_user_idx on journal.ride_participants (workspace_id, user_id);

-- 至少 1 位參與者（延遲到交易結束；主表與參與者在同一交易建立）。
-- 參數：主表名稱、參與者表名稱、參與者表中指向主表的欄位。
create or replace function journal.require_participants()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  parent_table text := tg_argv[0];
  participant_table text := tg_argv[1];
  fk_column text := tg_argv[2];
  parent_id uuid;
  parent_exists boolean;
  has_participant boolean;
begin
  if tg_table_name = parent_table then
    parent_id := new.id;
  else
    parent_id := (to_jsonb(old) ->> fk_column)::uuid;
  end if;

  execute format('select exists (select 1 from journal.%I where id = $1)', parent_table)
    into parent_exists using parent_id;
  if not parent_exists then
    return null; -- 主表已刪除，參與者隨之 CASCADE
  end if;

  execute format('select exists (select 1 from journal.%I where %I = $1)', participant_table, fk_column)
    into has_participant using parent_id;
  if not has_participant then
    raise exception '每筆紀錄至少要有 1 位參與者' using errcode = 'check_violation';
  end if;
  return null;
end;
$$;

create constraint trigger trips_need_participant
  after insert on journal.trips deferrable initially deferred
  for each row execute function journal.require_participants('trips', 'trip_participants', 'trip_id');
create constraint trigger trip_participants_keep_one
  after delete or update on journal.trip_participants deferrable initially deferred
  for each row execute function journal.require_participants('trips', 'trip_participants', 'trip_id');

create constraint trigger station_visits_need_participant
  after insert on journal.station_visits deferrable initially deferred
  for each row execute function journal.require_participants('station_visits', 'visit_participants', 'visit_id');
create constraint trigger visit_participants_keep_one
  after delete or update on journal.visit_participants deferrable initially deferred
  for each row execute function journal.require_participants('station_visits', 'visit_participants', 'visit_id');

create constraint trigger train_rides_need_participant
  after insert on journal.train_rides deferrable initially deferred
  for each row execute function journal.require_participants('train_rides', 'ride_participants', 'ride_id');
create constraint trigger ride_participants_keep_one
  after delete or update on journal.ride_participants deferrable initially deferred
  for each row execute function journal.require_participants('train_rides', 'ride_participants', 'ride_id');
