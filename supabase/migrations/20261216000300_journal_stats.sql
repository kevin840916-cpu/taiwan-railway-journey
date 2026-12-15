-- Phase 4｜統計函式（docs/DATABASE.md §8；BR-04～06、BR-10～13、BR-33～35、BR-51～52、BR-61）
-- - 全部是 security invoker（預設）：呼叫者只看得到自己空間的資料（RLS），非成員一律得到空結果。
-- - 視角參數：users（使用者 id 陣列）＋ mode：
--     我的 = ([我], 'any')；另一半 = ([另一半], 'any')；任一人 = ([我, 另一半], 'any')；兩人共同 = ([我, 另一半], 'all')。
-- - 已軟刪除（deleted_at 非空）的紀錄不列入任何計算。
-- - 深度探索（BR-04）需要生活紀錄表，Phase 5 才加入；目前狀態只有 unlocked／passed（其餘視為 unvisited）。
-- 回滾：drop function。

-- ===== 視角 =====

create or replace function journal.assert_view(users uuid[], mode text)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if mode is null or mode not in ('any', 'all') then
    raise exception '視角模式必須是 any 或 all' using errcode = 'invalid_parameter_value';
  end if;
  if users is null or cardinality(users) = 0 then
    raise exception '視角至少要指定 1 位使用者' using errcode = 'invalid_parameter_value';
  end if;
end;
$$;

-- 符合視角的造訪（BR-51）：any = 任一指定使用者是參與者；all = 同一筆造訪包含全部指定使用者（BR-52）。
create or replace function journal.qualifying_visits(ws uuid, users uuid[], mode text)
returns setof journal.station_visits
language plpgsql
stable
set search_path = ''
as $$
begin
  perform journal.assert_view(users, mode);
  return query
    select v.*
      from journal.station_visits v
     where v.workspace_id = ws
       and v.deleted_at is null
       and (
         select count(distinct p.user_id)
           from journal.visit_participants p
          where p.visit_id = v.id and p.user_id = any (users)
       ) >= case mode when 'all' then cardinality(array(select distinct unnest(users))) else 1 end;
end;
$$;

create or replace function journal.qualifying_rides(ws uuid, users uuid[], mode text)
returns setof journal.train_rides
language plpgsql
stable
set search_path = ''
as $$
begin
  perform journal.assert_view(users, mode);
  return query
    select r.*
      from journal.train_rides r
     where r.workspace_id = ws
       and r.deleted_at is null
       and (
         select count(distinct p.user_id)
           from journal.ride_participants p
          where p.ride_id = r.id and p.user_id = any (users)
       ) >= case mode when 'all' then cardinality(array(select distinct unnest(users))) else 1 end;
end;
$$;

-- ===== 日期精度（BR-61）與造訪歸屬（BR-33） =====

-- 依精度回傳該日期涵蓋期間的最後一天（day：當天；month：月底；year：年底；unknown／NULL：NULL）。
create or replace function journal.period_end(d date, precision_ text)
returns date
language sql
immutable
set search_path = ''
as $$
  select case
    when d is null then null
    when precision_ = 'month' then (date_trunc('month', d) + interval '1 month - 1 day')::date
    when precision_ = 'year' then (date_trunc('year', d) + interval '1 year - 1 day')::date
    else d
  end;
$$;

-- 一筆造訪算「現行路網」還是「歷史站址探索」（BR-33、BR-35、A-08）：
--   - 已裁撤（closed）車站的所有站址 → historical。
--   - 現行站址（current）→ current。
--   - 歷史／預定站址：造訪期間（依精度）完全落在該站址作為車站位置的期間內 → current（當時就是這座車站）；
--     其餘（日期在停用之後、日期不詳、精度不足以判斷）→ historical（A-08 預設）。
create or replace function journal.visit_scope(
  station_status text,
  site_role text,
  site_valid_from date,
  site_valid_to date,
  site_valid_to_precision text,
  visited_on date,
  date_precision text
)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when station_status = 'closed' then 'historical'
    when site_role = 'current' then 'current'
    when visited_on is null or date_precision = 'unknown' then 'historical'
    when site_valid_to is null then 'historical'
    when (site_valid_from is null or visited_on >= site_valid_from)
     and journal.period_end(visited_on, date_precision)
         <= journal.period_end(site_valid_to, coalesce(site_valid_to_precision, 'day'))
      then 'current'
    else 'historical'
  end;
$$;

-- 符合視角的造訪＋歸屬（供以下函式共用）。
create or replace function journal.scoped_visits(ws uuid, users uuid[], mode text)
returns table (
  visit_id uuid,
  station_id uuid,
  site_id uuid,
  visited_on date,
  date_precision text,
  scope text
)
language sql
stable
set search_path = ''
as $$
  select v.id, v.station_id, v.site_id, v.visited_on, v.date_precision,
         journal.visit_scope(st.operational_status, s.site_role, s.valid_from, s.valid_to,
                             s.valid_to_precision, v.visited_on, v.date_precision)
    from journal.qualifying_visits(ws, users, mode) v
    join rail.station_sites s on s.id = v.site_id
    join rail.stations st on st.id = v.station_id;
$$;

-- ===== 乘車路段 =====

-- 符合視角的已搭乘路段（BR-12）：含被新路段取代時展開為新路段（BR-40，可多層）。
create or replace function journal.ridden_segments(ws uuid, users uuid[], mode text)
returns table (segment_id uuid, ride_count bigint)
language sql
stable
set search_path = ''
as $$
  with recursive ridden as (
    select rs.segment_id, r.id as ride_id
      from journal.qualifying_rides(ws, users, mode) r
      join journal.ride_segments rs on rs.ride_id = r.id
  ),
  expanded as (
    select segment_id, ride_id from ridden
    union
    select ss.new_segment_id, e.ride_id
      from expanded e
      join rail.segment_supersessions ss on ss.old_segment_id = e.segment_id
  )
  select segment_id, count(distinct ride_id) from expanded group by segment_id;
$$;

-- ===== 車站狀態（BR-04～06、BR-08、BR-10） =====
-- 只回傳有造訪或乘車的車站；不在結果中的車站為「未造訪」。
--   unlocked：有符合視角、歸屬 current 的造訪；已裁撤車站有任何符合視角的造訪也顯示已解鎖。
--   passed：沒有上述造訪，但符合視角的乘車路段端點包含此站（含上下車站與中途站）。
-- 首次／最近造訪依該站所有符合視角的造訪（含歷史站址）；精度 unknown 不參與排序（BR-06）。
create or replace function journal.station_status(ws uuid, users uuid[], mode text)
returns table (
  station_id uuid,
  station_code text,
  status text,
  first_on date,
  first_precision text,
  last_on date,
  last_precision text,
  visit_count bigint
)
language sql
stable
set search_path = ''
as $$
  with sv as (
    select * from journal.scoped_visits(ws, users, mode)
  ),
  visit_agg as (
    select sv.station_id,
           bool_or(sv.scope = 'current') as has_current,
           count(*) as visit_count,
           (array_agg(sv.visited_on order by sv.visited_on, sv.visit_id)
              filter (where sv.date_precision <> 'unknown'))[1] as first_on,
           (array_agg(sv.date_precision order by sv.visited_on, sv.visit_id)
              filter (where sv.date_precision <> 'unknown'))[1] as first_precision,
           (array_agg(sv.visited_on order by sv.visited_on desc, sv.visit_id)
              filter (where sv.date_precision <> 'unknown'))[1] as last_on,
           (array_agg(sv.date_precision order by sv.visited_on desc, sv.visit_id)
              filter (where sv.date_precision <> 'unknown'))[1] as last_precision
      from sv
     group by sv.station_id
  ),
  passed as (
    select distinct x.station_id
      from journal.ridden_segments(ws, users, mode) rsg
      join rail.segments sg on sg.id = rsg.segment_id
      cross join lateral (values (sg.station_a_id), (sg.station_b_id)) as x(station_id)
  )
  select st.id, st.code,
         case
           when va.station_id is not null and (va.has_current or st.operational_status = 'closed') then 'unlocked'
           when p.station_id is not null then 'passed'
           -- 只造訪過此站的歷史站址（BR-33）：現行路網仍是未造訪，但回傳造訪次數供車站頁顯示。
           else 'unvisited'
         end,
         va.first_on, va.first_precision, va.last_on, va.last_precision,
         coalesce(va.visit_count, 0)
    from rail.stations st
    left join visit_agg va on va.station_id = st.id
    left join passed p on p.station_id = st.id
   where va.station_id is not null or p.station_id is not null;
$$;

-- ===== 完成率分母（BR-34） =====

-- 列入現行路網分母的車站：operating（include_all 時含 suspended）且現行站址位置已知。
create or replace function journal.denominator_stations(include_all boolean)
returns table (station_id uuid, system_id uuid)
language sql
stable
set search_path = ''
as $$
  select st.id, st.system_id
    from rail.stations st
   where (st.operational_status = 'operating'
          or (include_all and st.operational_status = 'suspended'))
     and exists (
       select 1 from rail.station_sites s
        where s.station_id = st.id and s.site_role = 'current' and s.location_precision <> 'unknown'
     );
$$;

-- 列入完乘分母的路段：未被取代，營運中（include_all 時含暫停）。
create or replace function journal.denominator_segments(include_all boolean)
returns table (segment_id uuid, system_id uuid, length_m int, length_source text)
language sql
stable
set search_path = ''
as $$
  select sg.id, sg.system_id, sg.length_m, sg.length_source
    from rail.segments sg
   where not sg.is_superseded
     and (sg.status = 'operating' or (include_all and sg.status = 'suspended'));
$$;

-- ===== 系統完成率（BR-12、BR-34、BR-35） =====
-- 車站：分子 ⊆ 分母，只計 current 歸屬的造訪。
-- 路段：同時回傳長度與段數；有任何分母路段缺長度時，畫面改用段數（BR-12）。
create or replace function journal.system_completion(
  ws uuid, users uuid[], mode text, include_all boolean default false
)
returns table (
  system_id uuid,
  system_code text,
  stations_total bigint,
  stations_unlocked bigint,
  segments_total bigint,
  segments_ridden bigint,
  length_total_m bigint,
  length_ridden_m bigint,
  missing_length_count bigint,
  estimated_length_count bigint
)
language sql
stable
set search_path = ''
as $$
  with unlocked as (
    select distinct station_id from journal.scoped_visits(ws, users, mode) where scope = 'current'
  ),
  ridden as (
    select segment_id from journal.ridden_segments(ws, users, mode)
  ),
  ds as (select * from journal.denominator_stations(include_all)),
  dg as (select * from journal.denominator_segments(include_all))
  select sy.id, sy.code,
         (select count(*) from ds where ds.system_id = sy.id),
         (select count(*) from ds join unlocked u on u.station_id = ds.station_id where ds.system_id = sy.id),
         (select count(*) from dg where dg.system_id = sy.id),
         (select count(*) from dg join ridden r on r.segment_id = dg.segment_id where dg.system_id = sy.id),
         (select coalesce(sum(dg.length_m), 0) from dg where dg.system_id = sy.id),
         (select coalesce(sum(dg.length_m), 0) from dg join ridden r on r.segment_id = dg.segment_id
           where dg.system_id = sy.id),
         (select count(*) from dg where dg.system_id = sy.id and dg.length_source = 'none'),
         (select count(*) from dg where dg.system_id = sy.id and dg.length_source = 'geometry')
    from rail.systems sy;
$$;

-- ===== 路線完成率（BR-12：共用路段搭乘一次，每條包含它的路線都計入） =====
create or replace function journal.line_completion(
  ws uuid, users uuid[], mode text, include_all boolean default false
)
returns table (
  line_id uuid,
  system_code text,
  line_code text,
  stations_total bigint,
  stations_unlocked bigint,
  segments_total bigint,
  segments_ridden bigint,
  length_total_m bigint,
  length_ridden_m bigint,
  missing_length_count bigint,
  estimated_length_count bigint
)
language sql
stable
set search_path = ''
as $$
  with unlocked as (
    select distinct station_id from journal.scoped_visits(ws, users, mode) where scope = 'current'
  ),
  ridden as (
    select segment_id from journal.ridden_segments(ws, users, mode)
  ),
  ds as (select * from journal.denominator_stations(include_all)),
  dg as (select * from journal.denominator_segments(include_all)),
  line_st as (
    select distinct ls.line_id, ls.station_id
      from rail.line_stations ls
      join ds on ds.station_id = ls.station_id
     where ls.valid_to is null
  ),
  line_sg as (
    select distinct lsg.line_id, dg.segment_id, dg.length_m, dg.length_source
      from rail.line_segments lsg
      join dg on dg.segment_id = lsg.segment_id
  )
  -- 路線代碼只在系統內唯一（例如臺北捷運與台中捷運都有 g），所以一併回傳系統代碼
  select l.id, sy.code, l.code,
         (select count(*) from line_st x where x.line_id = l.id),
         (select count(*) from line_st x join unlocked u on u.station_id = x.station_id where x.line_id = l.id),
         (select count(*) from line_sg x where x.line_id = l.id),
         (select count(*) from line_sg x join ridden r on r.segment_id = x.segment_id where x.line_id = l.id),
         (select coalesce(sum(x.length_m), 0) from line_sg x where x.line_id = l.id),
         (select coalesce(sum(x.length_m), 0) from line_sg x join ridden r on r.segment_id = x.segment_id
           where x.line_id = l.id),
         (select count(*) from line_sg x where x.line_id = l.id and x.length_source = 'none'),
         (select count(*) from line_sg x where x.line_id = l.id and x.length_source = 'geometry')
    from rail.lines l
    join rail.systems sy on sy.id = l.system_id;
$$;

-- ===== 里程（BR-13） =====
-- 累計：每筆乘車實際搭乘的路段長度加總（重複搭乘重複計算）；不重複：以路段身分去重。
-- 使用乘車當時記錄的路段（不展開取代），因為那是實際搭乘的距離。
create or replace function journal.mileage(ws uuid, users uuid[], mode text)
returns table (
  cumulative_m bigint,
  unique_m bigint,
  cumulative_estimated_m bigint,
  unique_estimated_m bigint,
  missing_length_count bigint
)
language sql
stable
set search_path = ''
as $$
  with legs as (
    select rs.segment_id, sg.length_m, sg.length_source
      from journal.qualifying_rides(ws, users, mode) r
      join journal.ride_segments rs on rs.ride_id = r.id
      join rail.segments sg on sg.id = rs.segment_id
  ),
  uniq as (
    select distinct segment_id, length_m, length_source from legs
  )
  select coalesce((select sum(length_m) from legs), 0),
         coalesce((select sum(length_m) from uniq), 0),
         coalesce((select sum(length_m) from legs where length_source = 'geometry'), 0),
         coalesce((select sum(length_m) from uniq where length_source = 'geometry'), 0),
         (select count(*) from uniq where length_source = 'none');
$$;

-- ===== 歷史站址探索（BR-34、BR-35） =====
-- 歷史站址 = 已裁撤車站的所有站址＋其他車站的 former 站址；預設排除位置不明、不可合法造訪或可否造訪不明者。
create or replace function journal.historical_exploration(
  ws uuid, users uuid[], mode text, include_all boolean default false
)
returns table (sites_total bigint, sites_explored bigint)
language sql
stable
set search_path = ''
as $$
  with hist as (
    select s.id
      from rail.station_sites s
      join rail.stations st on st.id = s.station_id
     where (st.operational_status = 'closed' or s.site_role = 'former')
       and s.site_role <> 'planned'
       and (include_all or (s.location_precision <> 'unknown' and s.access_status in ('open', 'limited')))
  ),
  explored as (
    select distinct site_id from journal.scoped_visits(ws, users, mode) where scope = 'historical'
  )
  select (select count(*) from hist),
         (select count(*) from hist join explored e on e.site_id = hist.id);
$$;

-- ===== 權限 =====
-- 只開放給登入使用者；函式內查詢仍受 RLS 限制。
do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'journal'
       and p.proname in ('assert_view', 'qualifying_visits', 'qualifying_rides', 'period_end', 'visit_scope',
                         'scoped_visits', 'ridden_segments', 'station_status', 'denominator_stations',
                         'denominator_segments', 'system_completion', 'line_completion', 'mileage',
                         'historical_exploration')
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end
$$;
