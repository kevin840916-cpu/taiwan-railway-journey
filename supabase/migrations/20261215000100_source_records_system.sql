-- Phase 2B｜ops.source_records 依鐵道系統區分（D-51）
-- 問題：同一資料來源（例如 osm）底下，不同系統可能用相同的外部代碼
--       （台中綠線 g 與台北捷運松山新店線 g；高雄捷運 R10 與台北捷運 R10），
--       原本的唯一條件 (source_id, entity_type, external_id) 會把它們當成同一筆。
-- 做法：新增 system_id，唯一條件改為 (source_id, system_id, entity_type, external_id)。
--       既有資料由 entity_id 對應的 rail 實體回填 system_id，不改動任何 rail 資料。
-- 規格：docs/DATABASE.md §5.3
-- 回滾：
--   alter table ops.source_records drop constraint source_records_source_system_type_external_key;
--   alter table ops.source_records drop constraint source_records_system_required;
--   alter table ops.source_records add constraint source_records_source_id_entity_type_external_id_key
--     unique (source_id, entity_type, external_id);   -- 回滾前須確認沒有跨系統同代碼的紀錄
--   alter table ops.source_records drop column system_id;

alter table ops.source_records
  add column system_id uuid references rail.systems (id) on delete restrict;

-- 回填：依實體類型由 rail 實體取得所屬系統
update ops.source_records sr set system_id = e.system_id
  from rail.stations e
 where sr.entity_type = 'station' and e.id = sr.entity_id;

update ops.source_records sr set system_id = st.system_id
  from rail.station_sites ss
  join rail.stations st on st.id = ss.station_id
 where sr.entity_type = 'station_site' and ss.id = sr.entity_id;

update ops.source_records sr set system_id = e.system_id
  from rail.lines e
 where sr.entity_type = 'line' and e.id = sr.entity_id;

update ops.source_records sr set system_id = e.system_id
  from rail.segments e
 where sr.entity_type = 'segment' and e.id = sr.entity_id;

-- 回填不完整時中止，避免留下無法依系統查找的紀錄
do $$
declare
  n integer;
begin
  select count(*) into n from ops.source_records
   where system_id is null and entity_type <> 'operator';
  if n > 0 then
    raise exception '有 % 筆來源紀錄無法回填 system_id（entity_id 對不到 rail 實體），請先人工處理', n;
  end if;
end $$;

-- 除了業者（跨系統）以外，來源紀錄一定屬於某個系統
alter table ops.source_records
  add constraint source_records_system_required
  check (entity_type = 'operator' or system_id is not null);

alter table ops.source_records
  drop constraint source_records_source_id_entity_type_external_id_key;

-- 業者紀錄 system_id 為 NULL，以 nulls not distinct 維持「同來源同代碼只有一筆」
alter table ops.source_records
  add constraint source_records_source_system_type_external_key
  unique nulls not distinct (source_id, system_id, entity_type, external_id);
