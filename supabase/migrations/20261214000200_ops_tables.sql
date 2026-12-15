-- Phase 2A｜ops：資料來源、匯入批次、來源紀錄（冪等核心）、修訂審核
-- 規格：docs/DATABASE.md §5
-- 回滾：drop table ops.data_revisions, ops.source_records, ops.import_runs, ops.data_sources;

-- §5.1 資料來源（種子資料：supabase/seed/system/data-sources.json）
create table ops.data_sources (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9-]+$'),
  name text not null,
  url text,
  license text not null,
  -- 授權條款連結（政府資料開放授權條款要求顯名時附授權連結；Phase 2A 新增欄位，D-41）
  license_url text,
  attribution_text text,
  default_confidence text not null check (default_confidence in ('A', 'B', 'C', 'D')),
  access_notes text,
  last_checked_on date,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- §5.2 匯入批次
create table ops.import_runs (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references ops.data_sources (id) on delete restrict,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running'
    check (status in ('running', 'succeeded', 'failed', 'dry_run')),
  params jsonb not null default '{}'::jsonb,
  source_snapshot_hash text,
  stats jsonb,
  error text,
  triggered_by text
);

create index import_runs_source_idx on ops.import_runs (source_id, started_at desc);

-- §5.3 來源紀錄：同一來源、同一實體類型、同一外部代碼只有一筆（冪等匯入核心）
create table ops.source_records (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references ops.data_sources (id) on delete restrict,
  entity_type text not null
    check (entity_type in ('operator', 'line', 'station', 'station_site', 'line_station', 'segment', 'shape')),
  external_id text not null,
  -- 對應的 rail 內部 uuid（多態參照，無外鍵；由匯入程序維護）
  entity_id uuid,
  payload jsonb not null,
  payload_hash text not null check (payload_hash ~ '^[0-9a-f]{64}$'),
  first_seen_run_id uuid references ops.import_runs (id) on delete restrict,
  last_seen_run_id uuid references ops.import_runs (id) on delete restrict,
  missing_since_run_id uuid references ops.import_runs (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source_id, entity_type, external_id)
);

create index source_records_entity_idx on ops.source_records (entity_type, entity_id);

create trigger source_records_touch before update on ops.source_records
  for each row execute function rail.touch_updated_at();

create trigger data_sources_touch before update on ops.data_sources
  for each row execute function rail.touch_updated_at();

-- §5.4 修訂與人工審核：所有寫入 rail 的變更都留存
create table ops.data_revisions (
  id uuid primary key default gen_random_uuid(),
  run_id uuid references ops.import_runs (id) on delete restrict, -- 人工修訂為 NULL
  entity_table text not null,
  entity_id uuid,
  change_type text not null
    check (change_type in ('insert', 'update', 'status_change', 'rename', 'relocate', 'merge')),
  before jsonb,
  after jsonb,
  reason text,
  source_ref text,
  review_status text not null default 'pending'
    check (review_status in ('pending', 'approved', 'rejected', 'auto_applied')),
  -- Phase 4 建立 journal.profiles 後再加外鍵
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  check ((review_status in ('approved', 'rejected')) = (reviewed_at is not null))
);

create index data_revisions_pending_idx on ops.data_revisions (created_at) where review_status = 'pending';
create index data_revisions_entity_idx on ops.data_revisions (entity_table, entity_id);
create index data_revisions_run_idx on ops.data_revisions (run_id);
