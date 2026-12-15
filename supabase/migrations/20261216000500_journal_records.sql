-- Phase 4：登記造訪與乘車的寫入函式（D-61）。
--
-- 網站的鐵道主資料是靜態匯出檔（D-53），只有車站代碼與站址 key，沒有資料庫 id；
-- 這些函式在一次交易內把代碼換成 id 並寫入紀錄與參與者，避免「先寫造訪、再寫參與者」
-- 兩次呼叫之間觸發「至少一位參與者」的延遲約束。
--
-- 全部是 SECURITY INVOKER（預設）：以呼叫者身分執行，RLS 與欄位權限照常生效，
-- 非成員呼叫會在 insert 時被拒絕。只開放給 authenticated。
--
-- 回復：drop function 本檔建立的函式即可，不影響任何資料表。

-- ===== 站址 key（與 scripts/export/rail.mts 的規則一致） =====
-- 匯出檔以「角色＋同角色內序號」作為站址 key：第一個現行站址為 current，其餘為 current-2、former-1…
-- 同角色內依 valid_from（未知在前）、id 排序。
create or replace function journal.site_keys(p_station_id uuid)
returns table (site_id uuid, site_key text, site_role text, ordinal bigint)
language sql
stable
set search_path = ''
as $$
  select x.id,
         case when x.site_role = 'current' and x.n = 1 then 'current' else x.site_role || '-' || x.n end,
         x.site_role,
         row_number() over (order by (x.site_role <> 'current'), x.valid_from nulls first, x.id)
    from (
      select ss.id, ss.site_role, ss.valid_from,
             row_number() over (partition by ss.site_role order by ss.valid_from nulls first, ss.id) as n
        from rail.station_sites ss
       where ss.station_id = p_station_id
    ) x;
$$;

-- 解析站址：指定 key 時必須存在；未指定時用第一個現行站址，沒有現行站址就用排序第一個（與車站頁一致）。
create or replace function journal.resolve_site(p_station_id uuid, p_site_key text)
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v_site uuid;
begin
  if p_site_key is null then
    select site_id into v_site from journal.site_keys(p_station_id) order by ordinal limit 1;
  else
    select site_id into v_site from journal.site_keys(p_station_id) where site_key = p_site_key;
  end if;
  if v_site is null then
    raise exception '找不到車站站址（%）', coalesce(p_site_key, '預設');
  end if;
  return v_site;
end;
$$;

create or replace function journal.station_id_by_code(p_code text)
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v_id uuid;
begin
  select id into v_id from rail.stations where code = p_code;
  if v_id is null then
    raise exception '找不到車站 %', p_code;
  end if;
  return v_id;
end;
$$;

create or replace function journal.station_code_by_id(p_id uuid)
returns text
language sql
stable
set search_path = ''
as $$
  select code from rail.stations where id = p_id;
$$;

-- 乘車的車站順序（上車站＋每個路段的下一站）。以呼叫者身分執行，看不到的乘車回傳空結果。
create or replace function journal.ride_path(p_ride_id uuid)
returns table (system_code text, stations text[])
language sql
stable
set search_path = ''
as $$
  select sy.code,
         array[bs.code]
           || array_agg(case when rs.direction = 'a_to_b' then stb.code else sta.code end order by rs.seq)
    from journal.train_rides r
    join rail.systems sy on sy.id = r.system_id
    join rail.stations bs on bs.id = r.board_station_id
    join journal.ride_segments rs on rs.ride_id = r.id
    join rail.segments sg on sg.id = rs.segment_id
    join rail.stations sta on sta.id = sg.station_a_id
    join rail.stations stb on stb.id = sg.station_b_id
   where r.id = p_ride_id
   group by sy.code, bs.code;
$$;

-- 參與者：去除重複後至少一位（成員身分由複合 FK 檢查，BR-50）。
create or replace function journal.normalize_participants(p_participants uuid[])
returns uuid[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  v uuid[];
begin
  select coalesce(array_agg(distinct u), '{}') into v from unnest(p_participants) as u where u is not null;
  if cardinality(v) = 0 then
    raise exception '至少要有一位參與者';
  end if;
  return v;
end;
$$;

-- ===== 造訪 =====
create or replace function journal.record_visit(
  p_workspace_id uuid,
  p_station_code text,
  p_site_key text,
  p_visited_on date,
  p_date_precision text,
  p_participants uuid[],
  p_arrival_mode text default null,
  p_note text default null,
  p_created_via text default 'quick',
  p_ride_id uuid default null
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_station uuid := journal.station_id_by_code(p_station_code);
  v_users uuid[] := journal.normalize_participants(p_participants);
  v_id uuid;
begin
  insert into journal.station_visits
    (workspace_id, ride_id, station_id, site_id, visited_on, date_precision, arrival_mode, note, created_via)
  values
    (p_workspace_id, p_ride_id, v_station, journal.resolve_site(v_station, p_site_key),
     p_visited_on, p_date_precision, p_arrival_mode, nullif(btrim(p_note), ''), p_created_via)
  returning id into v_id;

  insert into journal.visit_participants (visit_id, workspace_id, user_id)
  select v_id, p_workspace_id, u from unnest(v_users) as u;
  return v_id;
end;
$$;

create or replace function journal.update_visit(
  p_visit_id uuid,
  p_site_key text,
  p_visited_on date,
  p_date_precision text,
  p_participants uuid[],
  p_arrival_mode text,
  p_note text
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_ws uuid;
  v_station uuid;
  v_users uuid[] := journal.normalize_participants(p_participants);
begin
  select workspace_id, station_id into v_ws, v_station
    from journal.station_visits where id = p_visit_id and deleted_at is null;
  if v_ws is null then
    raise exception '找不到這筆造訪紀錄';
  end if;

  update journal.station_visits
     set site_id = journal.resolve_site(v_station, p_site_key),
         visited_on = p_visited_on,
         date_precision = p_date_precision,
         arrival_mode = p_arrival_mode,
         note = nullif(btrim(p_note), '')
   where id = p_visit_id;

  delete from journal.visit_participants where visit_id = p_visit_id and not (user_id = any (v_users));
  insert into journal.visit_participants (visit_id, workspace_id, user_id)
  select p_visit_id, v_ws, u from unnest(v_users) as u
  on conflict do nothing;
end;
$$;

-- ===== 乘車 =====
-- p_path：依搭乘順序的車站代碼（上車站、經過的每一站、下車站）。路徑由網站依路網計算並經使用者確認（BR-11）；
-- 這裡只把相鄰兩站換成路段，路段必須存在且為現行（未被取代）。連續性由 check_ride_path 觸發器再檢查。
create or replace function journal.record_ride(
  p_workspace_id uuid,
  p_system_code text,
  p_path text[],
  p_ride_on date,
  p_date_precision text,
  p_participants uuid[],
  p_register_visits boolean default true,
  p_train_no text default null,
  p_train_type text default null,
  p_note text default null
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_system uuid;
  v_users uuid[] := journal.normalize_participants(p_participants);
  v_ids uuid[];
  v_ride uuid;
  v_seg uuid;
  v_dir text;
  i int;
  n int := coalesce(cardinality(p_path), 0);
begin
  select id into v_system from rail.systems where code = p_system_code;
  if v_system is null then
    raise exception '找不到鐵道系統 %', p_system_code;
  end if;
  if n < 2 then
    raise exception '乘車至少要經過一個路段';
  end if;

  select array_agg(journal.station_id_by_code(c) order by ord) into v_ids
    from unnest(p_path) with ordinality as t(c, ord);

  insert into journal.train_rides
    (workspace_id, system_id, board_station_id, alight_station_id, ride_on, date_precision,
     train_no, train_type, note)
  values
    (p_workspace_id, v_system, v_ids[1], v_ids[n], p_ride_on, p_date_precision,
     nullif(btrim(p_train_no), ''), nullif(btrim(p_train_type), ''), nullif(btrim(p_note), ''))
  returning id into v_ride;

  for i in 1 .. n - 1 loop
    select sg.id,
           case when sg.station_a_id = v_ids[i] then 'a_to_b' else 'b_to_a' end
      into v_seg, v_dir
      from rail.segments sg
     where sg.system_id = v_system
       and not sg.is_superseded
       and ((sg.station_a_id = v_ids[i] and sg.station_b_id = v_ids[i + 1])
         or (sg.station_b_id = v_ids[i] and sg.station_a_id = v_ids[i + 1]))
     order by (sg.path_code <> 'default'), sg.path_code
     limit 1;
    if v_seg is null then
      raise exception '路網沒有 % 到 % 的路段', p_path[i], p_path[i + 1];
    end if;
    insert into journal.ride_segments (ride_id, workspace_id, seq, segment_id, direction)
    values (v_ride, p_workspace_id, i, v_seg, v_dir);
  end loop;

  insert into journal.ride_participants (ride_id, workspace_id, user_id)
  select v_ride, p_workspace_id, u from unnest(v_users) as u;

  -- 同時登記上下車站造訪（BR-08、A-07）；中途站只算「曾經過」，不建立造訪。
  if p_register_visits then
    perform journal.record_visit(p_workspace_id, p_path[1], null, p_ride_on, p_date_precision,
                                 v_users, null, null, 'ride_form', v_ride);
    if v_ids[n] <> v_ids[1] then
      perform journal.record_visit(p_workspace_id, p_path[n], null, p_ride_on, p_date_precision,
                                   v_users, null, null, 'ride_form', v_ride);
    end if;
  end if;
  return v_ride;
end;
$$;

-- 修改乘車的日期、參與者與選填欄位。路徑不在這裡修改：要改路徑請刪除後重新登記，
-- 避免已登記的上下車站造訪與新路徑不一致。
create or replace function journal.update_ride(
  p_ride_id uuid,
  p_ride_on date,
  p_date_precision text,
  p_participants uuid[],
  p_train_no text,
  p_train_type text,
  p_note text
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_ws uuid;
  v_users uuid[] := journal.normalize_participants(p_participants);
begin
  select workspace_id into v_ws from journal.train_rides where id = p_ride_id and deleted_at is null;
  if v_ws is null then
    raise exception '找不到這筆乘車紀錄';
  end if;

  update journal.train_rides
     set ride_on = p_ride_on,
         date_precision = p_date_precision,
         train_no = nullif(btrim(p_train_no), ''),
         train_type = nullif(btrim(p_train_type), ''),
         note = nullif(btrim(p_note), '')
   where id = p_ride_id;

  delete from journal.ride_participants where ride_id = p_ride_id and not (user_id = any (v_users));
  insert into journal.ride_participants (ride_id, workspace_id, user_id)
  select p_ride_id, v_ws, u from unnest(v_users) as u
  on conflict do nothing;
end;
$$;

-- 刪除與復原（軟刪除，BR-02、4-8）：乘車連同「隨乘車登記的上下車站造訪」一起處理。
create or replace function journal.set_ride_deleted(p_ride_id uuid, p_deleted boolean)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_found boolean;
begin
  update journal.train_rides
     set deleted_at = case when p_deleted then now() else null end
   where id = p_ride_id
  returning true into v_found;
  if v_found is null then
    raise exception '找不到這筆乘車紀錄';
  end if;
  update journal.station_visits
     set deleted_at = case when p_deleted then now() else null end
   where ride_id = p_ride_id and created_via = 'ride_form';
end;
$$;

revoke all on function journal.site_keys(uuid) from public;
revoke all on function journal.resolve_site(uuid, text) from public;
revoke all on function journal.station_id_by_code(text) from public;
revoke all on function journal.normalize_participants(uuid[]) from public;
revoke all on function journal.station_code_by_id(uuid) from public;
revoke all on function journal.ride_path(uuid) from public;
revoke all on function journal.record_visit(uuid, text, text, date, text, uuid[], text, text, text, uuid) from public;
revoke all on function journal.update_visit(uuid, text, date, text, uuid[], text, text) from public;
revoke all on function journal.record_ride(uuid, text, text[], date, text, uuid[], boolean, text, text, text) from public;
revoke all on function journal.update_ride(uuid, date, text, uuid[], text, text, text) from public;
revoke all on function journal.set_ride_deleted(uuid, boolean) from public;

grant execute on function journal.site_keys(uuid) to authenticated, service_role;
grant execute on function journal.resolve_site(uuid, text) to authenticated, service_role;
grant execute on function journal.station_id_by_code(text) to authenticated, service_role;
grant execute on function journal.normalize_participants(uuid[]) to authenticated, service_role;
grant execute on function journal.station_code_by_id(uuid) to authenticated, service_role;
grant execute on function journal.ride_path(uuid) to authenticated, service_role;
grant execute on function journal.record_visit(uuid, text, text, date, text, uuid[], text, text, text, uuid)
  to authenticated, service_role;
grant execute on function journal.update_visit(uuid, text, date, text, uuid[], text, text)
  to authenticated, service_role;
grant execute on function journal.record_ride(uuid, text, text[], date, text, uuid[], boolean, text, text, text)
  to authenticated, service_role;
grant execute on function journal.update_ride(uuid, date, text, uuid[], text, text, text)
  to authenticated, service_role;
grant execute on function journal.set_ride_deleted(uuid, boolean) to authenticated, service_role;
