-- Phase 2A｜rail：鐵道主資料
-- 規格：docs/DATABASE.md §3（列舉值，以 text + CHECK 實作，D-12）、§4（資料表）
-- 業務規則：docs/BUSINESS_RULES.md BR-13、BR-14、BR-20～22、BR-30～35、BR-40
-- 日期欄位：*_on 搭配 *_on_precision（day／month／year）；兩者同時為 NULL 或同時有值。
-- 回滾：drop schema rail cascade 後重新套用 20261214000100（此時尚無私人資料引用主資料）

-- §4.1 營運業者
create table rail.operators (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9-]+$'),
  name_zh text not null,
  name_en text,
  website_url text,
  country_code char(2) not null default 'TW',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- §4.2 鐵道系統（完成率計算單位）
create table rail.systems (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9-]+$'),
  operator_id uuid references rail.operators (id) on delete restrict,
  name_zh text not null,
  name_en text,
  system_type text not null
    check (system_type in ('conventional', 'high_speed', 'forest', 'tourist', 'sugar', 'metro', 'light_rail', 'heritage')),
  stamp_style text not null
    check (stamp_style in ('tra', 'thsr', 'forest', 'tourist', 'sugar', 'metro', 'light_rail', 'heritage')),
  country_code char(2) not null default 'TW',
  is_historical_only boolean not null default false,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index systems_operator_idx on rail.systems (operator_id);

-- §4.3 路線
create table rail.lines (
  id uuid primary key default gen_random_uuid(),
  system_id uuid not null references rail.systems (id) on delete restrict,
  code text not null check (code ~ '^[a-z0-9-]+$'),
  name_zh text,
  name_en text,
  color text check (color ~ '^#[0-9A-F]{6}$'),
  line_kind text check (line_kind in ('main', 'branch', 'loop', 'tourist')),
  is_loop boolean not null default false,
  status text not null default 'operating'
    check (status in ('planned', 'operating', 'suspended', 'closed')),
  opened_on date,
  opened_on_precision text check (opened_on_precision in ('day', 'month', 'year')),
  closed_on date,
  closed_on_precision text check (closed_on_precision in ('day', 'month', 'year')),
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (system_id, code),
  check ((opened_on is null) = (opened_on_precision is null)),
  check ((closed_on is null) = (closed_on_precision is null))
);

-- §4.7 轉乘群組（BR-21：只用於顯示，不影響計數）
create table rail.station_groups (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9-]+$'),
  name_zh text not null,
  name_en text,
  display_geom extensions.geography(Point, 4326),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- §4.4 車站身分：code 永不變更、永不重用（BR-40）
create table rail.stations (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9-]+$'),
  system_id uuid not null references rail.systems (id) on delete restrict,
  group_id uuid references rail.station_groups (id) on delete set null,
  name_zh text not null,
  name_en text,
  operational_status text not null default 'operating'
    check (operational_status in ('planned', 'operating', 'suspended', 'closed')),
  opened_on date,
  opened_on_precision text check (opened_on_precision in ('day', 'month', 'year')),
  closed_on date,
  closed_on_precision text check (closed_on_precision in ('day', 'month', 'year')),
  history_summary text,
  confidence text not null check (confidence in ('A', 'B', 'C', 'D')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((opened_on is null) = (opened_on_precision is null)),
  check ((closed_on is null) = (closed_on_precision is null))
);

create index stations_system_idx on rail.stations (system_id);
create index stations_group_idx on rail.stations (group_id);
create index stations_name_trgm_idx on rail.stations using gin (name_zh extensions.gin_trgm_ops);

-- code 一經建立不可修改（BR-40；URL /stations/[code] 永久有效）
create or replace function rail.prevent_station_code_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.code is distinct from old.code then
    raise exception '車站 code 不可變更（BR-40）：% → %', old.code, new.code
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke all on function rail.prevent_station_code_change() from public;

create trigger stations_code_immutable before update of code on rail.stations
  for each row execute function rail.prevent_station_code_change();

-- §4.5 站址：身分與站址分離（BR-30～33）
create table rail.station_sites (
  id uuid primary key default gen_random_uuid(),
  station_id uuid not null references rail.stations (id) on delete restrict,
  site_role text not null check (site_role in ('current', 'former', 'planned')),
  label text,
  geom extensions.geography(Point, 4326),
  location_precision text not null check (location_precision in ('exact', 'approximate', 'unknown')),
  address text,
  county_code text,
  town_code text,
  valid_from date,
  valid_from_precision text check (valid_from_precision in ('day', 'month', 'year')),
  valid_to date,
  valid_to_precision text check (valid_to_precision in ('day', 'month', 'year')),
  preservation_status text not null default 'unknown'
    check (preservation_status in ('in_service', 'preserved', 'heritage', 'ruins', 'demolished', 'unknown')),
  access_status text not null default 'unknown'
    check (access_status in ('open', 'limited', 'closed', 'unknown')),
  heritage_ref text,
  confidence text not null check (confidence in ('A', 'B', 'C', 'D')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- 位置不明 ⇔ 沒有座標（BR-35：位置不明者不入預設分母）
  check ((location_precision = 'unknown') = (geom is null)),
  check ((valid_from is null) = (valid_from_precision is null)),
  check ((valid_to is null) = (valid_to_precision is null))
);

-- 每站至多一個現行站址（BR-32）
create unique index station_sites_one_current_idx on rail.station_sites (station_id) where site_role = 'current';
create index station_sites_station_idx on rail.station_sites (station_id);
create index station_sites_geom_idx on rail.station_sites using gist (geom);

-- §4.6 歷史名稱與別名（別名隨車站存在；車站本身不可刪）
create table rail.station_aliases (
  id uuid primary key default gen_random_uuid(),
  station_id uuid not null references rail.stations (id) on delete cascade,
  name text not null,
  lang text not null default 'zh-Hant',
  alias_type text not null check (alias_type in ('former_name', 'alternate', 'romanization', 'abbreviation')),
  valid_from date,
  valid_from_precision text check (valid_from_precision in ('day', 'month', 'year')),
  valid_to date,
  valid_to_precision text check (valid_to_precision in ('day', 'month', 'year')),
  source_note text,
  confidence text not null check (confidence in ('A', 'B', 'C', 'D')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((valid_from is null) = (valid_from_precision is null)),
  check ((valid_to is null) = (valid_to_precision is null))
);

create index station_aliases_station_idx on rail.station_aliases (station_id);
create index station_aliases_name_trgm_idx on rail.station_aliases using gin (name extensions.gin_trgm_ops);

-- §4.8 路線站序。valid_from 可為 NULL（起始日不明），以 NULLS NOT DISTINCT 確保唯一（PG15+）。
create table rail.line_stations (
  id uuid primary key default gen_random_uuid(),
  line_id uuid not null references rail.lines (id) on delete restrict,
  variant text not null default 'main' check (variant ~ '^[a-z0-9-]+$'),
  seq int not null check (seq >= 0),
  station_id uuid not null references rail.stations (id) on delete restrict,
  km_marker numeric(8, 3),
  valid_from date,
  valid_to date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint line_stations_seq_key unique nulls not distinct (line_id, variant, seq, valid_from)
);

create index line_stations_station_idx on rail.line_stations (station_id);

-- §4.9 路段（相鄰兩站，無方向性）
create table rail.segments (
  id uuid primary key default gen_random_uuid(),
  system_id uuid not null references rail.systems (id) on delete restrict,
  station_a_id uuid not null references rail.stations (id) on delete restrict,
  station_b_id uuid not null references rail.stations (id) on delete restrict,
  path_code text not null default 'default' check (path_code ~ '^[a-z0-9-]+$'),
  length_m int check (length_m > 0),
  length_source text not null default 'none' check (length_source in ('official', 'geometry', 'none')),
  geom extensions.geography(LineString, 4326),
  status text not null default 'operating'
    check (status in ('planned', 'operating', 'suspended', 'closed')),
  is_superseded boolean not null default false,
  valid_from date,
  valid_to date,
  confidence text not null check (confidence in ('A', 'B', 'C', 'D')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (station_a_id < station_b_id),
  -- BR-13：沒有長度就必須標記 none；有長度就不可為 none
  check ((length_m is null) = (length_source = 'none')),
  unique (system_id, station_a_id, station_b_id, path_code)
);

create index segments_station_b_idx on rail.segments (station_b_id);
create index segments_geom_idx on rail.segments using gist (geom);

-- §4.10 路線組成路段（共用路段可出現在多條路線，BR-12）
create table rail.line_segments (
  line_id uuid not null references rail.lines (id) on delete restrict,
  variant text not null default 'main' check (variant ~ '^[a-z0-9-]+$'),
  seq int not null check (seq >= 0),
  segment_id uuid not null references rail.segments (id) on delete restrict,
  created_at timestamptz not null default now(),
  primary key (line_id, variant, seq)
);

create index line_segments_segment_idx on rail.line_segments (segment_id);

-- §4.11 路段取代對照（BR-40）
create table rail.segment_supersessions (
  old_segment_id uuid not null references rail.segments (id) on delete restrict,
  new_segment_id uuid not null references rail.segments (id) on delete restrict,
  effective_on date,
  created_at timestamptz not null default now(),
  primary key (old_segment_id, new_segment_id),
  check (old_segment_id <> new_segment_id)
);

create index segment_supersessions_new_idx on rail.segment_supersessions (new_segment_id);

-- §4.12 路線線型
create table rail.line_shapes (
  id uuid primary key default gen_random_uuid(),
  line_id uuid not null references rail.lines (id) on delete restrict,
  variant text not null default 'main' check (variant ~ '^[a-z0-9-]+$'),
  geom extensions.geography(MultiLineString, 4326) not null,
  simplified_geom extensions.geometry(MultiLineString, 4326),
  source_id uuid not null references ops.data_sources (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (line_id, variant, source_id)
);

create index line_shapes_geom_idx on rail.line_shapes using gist (geom);

-- updated_at trigger
do $$
declare
  t text;
begin
  foreach t in array array[
    'operators', 'systems', 'lines', 'station_groups', 'stations', 'station_sites',
    'station_aliases', 'line_stations', 'segments', 'line_shapes'
  ] loop
    execute format(
      'create trigger %I before update on rail.%I for each row execute function rail.touch_updated_at()',
      t || '_touch', t
    );
  end loop;
end
$$;
