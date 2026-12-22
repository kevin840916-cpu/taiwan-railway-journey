# 資料庫設計（DATABASE）

> 狀態：`rail`、`ops` **已於 Phase 2A 建立 Migration**（`supabase/migrations/`，只在容器內與 CI 的拋棄式資料庫套用過，尚未套用到 Supabase，D-40）；與本設計稿的差異見 [DECISIONS.md D-45](./DECISIONS.md#d-45-migration-與-phase-0-設計稿的差異-)。`journal` 仍為設計稿，於 Phase 4–6 建立。
> 目標資料庫：PostgreSQL（Supabase 託管）+ PostGIS。
> 計算規則依 [BUSINESS_RULES.md](./BUSINESS_RULES.md)；權限依 [SECURITY.md](./SECURITY.md)。

---

## 1. 設計原則

1. **主資料與私人資料分離**：三個 schema。
   | Schema | 內容 | 誰可寫入 | 是否透過 API 暴露 |
   |---|---|---|---|
   | `rail` | 鐵道主資料（業者、系統、路線、車站、站址、路段、線型） | 僅匯入程序（service role） | 是，所有已登入者唯讀 |
   | `journal` | 私人資料（帳號、共享空間、旅行、造訪、乘車、生活、媒體、願望、成就） | 共享空間成員（受 RLS 限制） | 是，受 RLS |
   | `ops` | 資料維護（資料來源、匯入批次、來源紀錄、修訂審核） | 僅匯入程序 | **否** |
2. **穩定識別碼**：所有表主鍵為 `uuid`（`gen_random_uuid()`）。車站另有人類可讀、永不變更的 `code`（見 §4）。不以官方代碼作為主鍵。
3. **私人資料引用主資料一律 `ON DELETE RESTRICT`**，主資料不可硬刪除（BR-40）。
4. **共享空間一致性**：私人資料表皆帶 `workspace_id`；參與者表使用複合外鍵確保參與者是同一空間成員（§6.3）。
5. **軟刪除**：`trips`、`station_visits`、`train_rides`、`experiences`、`media_assets` 有 `deleted_at`，30 天後由排程清除（Phase 7）。其他表直接刪除。
6. **稽核欄位**：私人資料表皆有 `created_at`、`updated_at`（trigger 維護）、`created_by`。
7. **統計不落地**：統計以 SQL View／函式即時計算（`security_invoker = true`，讓 RLS 生效）；若效能不足再加 materialized view，且必須可完整重算。
8. **命名**：snake_case；資料表複數；列舉型別以 `CHECK` 約束或 PostgreSQL enum 實作（Phase 2 決定，見 D-12）。

---

## 2. ERD

### 2.1 鐵道主資料（`rail`）與資料維護（`ops`）

```mermaid
erDiagram
    operators ||--o{ systems : "營運"
    systems ||--o{ lines : "包含"
    systems ||--o{ stations : "包含"
    systems ||--o{ segments : "包含"
    station_groups |o--o{ stations : "轉乘群組"
    stations ||--o{ station_sites : "站址"
    stations ||--o{ station_aliases : "名稱"
    lines ||--o{ line_stations : "站序"
    stations ||--o{ line_stations : ""
    lines ||--o{ line_segments : "路段組成"
    segments ||--o{ line_segments : ""
    stations ||--o{ segments : "端點A"
    stations ||--o{ segments : "端點B"
    lines ||--o{ line_shapes : "線型"
    segments |o--o{ segment_supersessions : "取代"

    data_sources ||--o{ import_runs : ""
    data_sources ||--o{ source_records : ""
    import_runs ||--o{ data_revisions : ""

    operators { uuid id PK
        text code UK
        text name_zh }
    systems { uuid id PK
        text code UK
        uuid operator_id FK
        text system_type
        text stamp_style }
    lines { uuid id PK
        uuid system_id FK
        text code
        text name_zh
        text color
        bool is_loop
        text status }
    stations { uuid id PK
        text code UK
        uuid system_id FK
        uuid group_id FK
        text name_zh
        text operational_status }
    station_sites { uuid id PK
        uuid station_id FK
        text site_role
        geography geom
        text access_status
        text confidence }
    station_aliases { uuid id PK
        uuid station_id FK
        text name
        text alias_type }
    station_groups { uuid id PK
        text code UK
        text name_zh }
    line_stations { uuid line_id FK
        text variant
        int seq
        uuid station_id FK }
    segments { uuid id PK
        uuid system_id FK
        uuid station_a_id FK
        uuid station_b_id FK
        int length_m
        geography geom }
    line_segments { uuid line_id FK
        uuid segment_id FK
        text variant
        int seq }
    line_shapes { uuid id PK
        uuid line_id FK
        geography geom }
    segment_supersessions { uuid old_segment_id FK
        uuid new_segment_id FK }
    data_sources { uuid id PK
        text code UK
        text license }
    import_runs { uuid id PK
        uuid source_id FK
        text status }
    source_records { uuid id PK
        uuid source_id FK
        uuid system_id FK
        text entity_type
        text external_id
        uuid entity_id }
    data_revisions { uuid id PK
        text entity_table
        uuid entity_id
        text review_status }
```

### 2.2 私人資料（`journal`）

```mermaid
erDiagram
    profiles ||--o{ workspace_members : ""
    workspaces ||--o{ workspace_members : ""
    workspaces ||--o{ workspace_invitations : ""
    workspaces ||--o{ trips : ""
    trips ||--o{ trip_participants : ""
    trips |o--o{ station_visits : ""
    trips |o--o{ train_rides : ""
    trips |o--o{ experiences : ""
    trips |o--o{ expenses : ""
    station_visits ||--o{ visit_participants : ""
    train_rides ||--o{ ride_participants : ""
    train_rides ||--o{ ride_segments : ""
    experiences ||--o{ experience_participants : ""
    station_visits |o--o{ experiences : "深度探索"
    places |o--o{ experiences : ""
    experience_categories ||--o{ experiences : ""
    experiences ||--o{ experience_items : ""
    experiences ||--o{ experience_tags : ""
    tags ||--o{ experience_tags : ""
    experiences |o--o{ expenses : ""
    train_rides |o--o{ expenses : ""
    media_assets ||--o{ media_links : ""
    profiles ||--o{ reviews : "作者"
    workspaces ||--o{ wishlist_items : ""
    workspaces ||--o{ achievement_unlocks : ""

    profiles { uuid id PK "= auth.users.id"
        text display_name }
    workspaces { uuid id PK
        text name
        text timezone }
    workspace_members { uuid workspace_id PK
        uuid user_id PK
        text role }
    trips { uuid id PK
        uuid workspace_id FK
        text title
        date start_on
        date end_on }
    station_visits { uuid id PK
        uuid workspace_id FK
        uuid station_id FK "rail"
        uuid site_id FK "rail"
        date visited_on
        text date_precision }
    train_rides { uuid id PK
        uuid workspace_id FK
        uuid system_id FK "rail"
        uuid board_station_id FK
        uuid alight_station_id FK }
    ride_segments { uuid ride_id PK
        int seq PK
        uuid segment_id FK "rail" }
    experiences { uuid id PK
        uuid workspace_id FK
        uuid category_id FK
        uuid visit_id FK
        jsonb details }
    expenses { uuid id PK
        uuid workspace_id FK
        numeric amount_twd }
    media_assets { uuid id PK
        uuid workspace_id FK
        text object_key }
    media_links { uuid id PK
        uuid media_id FK }
    reviews { uuid id PK
        uuid author_id FK }
    wishlist_items { uuid id PK
        text kind }
    achievement_unlocks { uuid id PK
        text achievement_code }
```

`journal.station_visits`、`train_rides`、`ride_segments`、`wishlist_items` 以外鍵指向 `rail` 表（`RESTRICT`）；圖中以註記表示，未畫跨 schema 連線以保持可讀性。

### 2.3 鐵道貓咪圖鑑（`journal`，見 §6.10）

```mermaid
erDiagram
    workspaces ||--o{ cats : ""
    cats ||--o{ cat_encounters : "相遇"
    cat_encounters ||--o{ cat_encounter_participants : ""
    workspace_members ||--o{ cat_encounter_participants : ""
    cats ||--o{ cat_station_associations : "常駐車站"
    cats ||--o{ cat_favorites : "最愛"
    profiles ||--o{ cat_favorites : ""
    cats ||--o{ cat_merges : "來源"
    cats ||--o{ cat_merges : "目標"
    cats |o--o| cats : "merged_into"
    trips |o--o{ cat_encounters : ""
    station_visits |o--o{ cat_encounters : ""
    places |o--o{ cat_encounters : ""
    cats ||--o{ media_links : "個體照片"
    cat_encounters ||--o{ media_links : "相遇照片"
    media_assets ||--o{ media_links : ""

    cats { uuid id PK
        uuid workspace_id FK
        int collection_no "確認後取號"
        text nickname
        text identity_status
        uuid merged_into_cat_id FK }
    cat_encounters { uuid id PK
        uuid cat_id FK
        date encountered_on
        uuid station_id FK "rail"
        uuid visit_id FK }
    cat_encounter_participants { uuid encounter_id PK
        uuid user_id PK }
    cat_station_associations { uuid cat_id PK
        uuid station_id PK "rail"
        text association_type }
    cat_favorites { uuid cat_id PK
        uuid user_id PK }
    cat_merges { uuid id PK
        uuid source_cat_id FK
        uuid target_cat_id FK
        jsonb snapshot
        timestamptz undone_at }
```

---

## 3. 列舉值（Domain）

| 名稱 | 值 | 用於 |
|---|---|---|
| `system_type` | `conventional`、`high_speed`、`forest`、`tourist`、`sugar`、`metro`、`light_rail`、`heritage` | systems |
| `line_status` / `operational_status` | `planned`、`operating`、`suspended`、`closed` | lines、stations、segments |
| `site_role` | `current`、`former`、`planned` | station_sites |
| `location_precision` | `exact`、`approximate`、`unknown` | station_sites |
| `preservation_status` | `in_service`、`preserved`、`heritage`、`ruins`、`demolished`、`unknown` | station_sites |
| `access_status` | `open`、`limited`、`closed`、`unknown` | station_sites |
| `confidence` | `A`、`B`、`C`、`D` | stations、station_sites、segments、station_aliases |
| `alias_type` | `former_name`、`alternate`、`romanization`、`abbreviation` | station_aliases |
| `date_precision` | `day`、`month`、`year`、`unknown` | 所有使用者日期 |
| `arrival_mode` | `train`、`hsr`、`metro`、`car`、`scooter`、`bicycle`、`bus`、`walk`、`other` | station_visits |
| `revisit_intent` | `yes`、`maybe`、`no` | station_visits、experiences、reviews |
| `member_role` | `owner`、`member` | workspace_members |
| `wishlist_kind` | `station`、`line`、`restaurant`、`cafe`、`course`、`event`、`souvenir`、`place`、`other` | wishlist_items |
| `wishlist_status` | `open`、`done`、`dropped` | wishlist_items |
| `length_source` | `official`、`geometry`、`none` | segments |
| `review_status` | `pending`、`approved`、`rejected`、`auto_applied` | data_revisions |
| `cat_identity_status` | `confirmed`、`unconfirmed`、`merged` | cats |
| `cat_role` | `shop`（店家貓）、`community`（社區貓）、`street`（街貓）、`unknown`（不明） | cats |
| `cat_sex` | `unknown`、`male`、`female` | cats |
| `cat_coat_color` | `orange`、`black`、`white`、`gray`、`tabby`、`calico`、`tortoiseshell`、`tuxedo`、`pointed`、`cream`、`other` | cats.coat_colors（陣列元素） |
| `cat_encounter_via` | `new_cat`、`known_cat`、`unconfirmed` | cat_encounters |
| `cat_association_type` | `home`（常駐）、`frequent`（常出沒） | cat_station_associations |

---

## 4. 鐵道主資料（`rail`）

> 所有 `rail` 表另有 `created_at`、`updated_at`。`confidence` 預設依資料來源（見 [DATA_SOURCES.md](./DATA_SOURCES.md#4-可信度分級)）。

### 4.1 `rail.operators` 營運業者
| 欄位 | 型別 | 約束 | 說明 |
|---|---|---|---|
| id | uuid | PK | |
| code | text | UNIQUE NOT NULL | 內部代碼，例如 `TRA`。不直接沿用外部代碼的大小寫 |
| name_zh / name_en | text | name_zh NOT NULL | |
| website_url | text | | |
| country_code | char(2) | NOT NULL DEFAULT 'TW' | 未來擴充其他國家 |

### 4.2 `rail.systems` 鐵道系統（完成率計算單位）
| 欄位 | 型別 | 約束 | 說明 |
|---|---|---|---|
| id | uuid | PK | |
| code | text | UNIQUE NOT NULL | 例如 `tra`、`thsr`、`trtc` |
| operator_id | uuid | FK operators RESTRICT | |
| name_zh / name_en | text | | |
| system_type | text | NOT NULL | 見 §3 |
| stamp_style | text | NOT NULL | 印章樣式鍵（見 [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md#10-數位紀念章)） |
| country_code | char(2) | DEFAULT 'TW' | |
| is_historical_only | boolean | DEFAULT false | 全系統已停駛（例如已廢止的糖鐵路網） |
| sort_order | int | | |

### 4.3 `rail.lines` 路線
| 欄位 | 型別 | 約束 | 說明 |
|---|---|---|---|
| id | uuid | PK | |
| system_id | uuid | FK systems RESTRICT | |
| code | text | NOT NULL；UNIQUE(system_id, code) | |
| name_zh / name_en | text | | |
| color | text | CHECK 符合 `^#[0-9A-F]{6}$` | 官方代表色；無則 NULL，前端以系統色替代 |
| line_kind | text | | `main`、`branch`、`loop`、`tourist`… |
| is_loop | boolean | DEFAULT false | BR-14 |
| status | text | NOT NULL | §3 |
| opened_on / closed_on | date + `*_precision` | | |
| sort_order | int | | |

### 4.4 `rail.stations` 車站身分
| 欄位 | 型別 | 約束 | 說明 |
|---|---|---|---|
| id | uuid | PK | 內部 FK 使用 |
| code | text | UNIQUE NOT NULL，CHECK `^[a-z0-9-]+$` | **永不變更、永不重用**。建立時產生，格式 `{system_code}-{序號或來源代碼}`，之後即使來源代碼改變也不重算。用於 URL `/stations/[code]` |
| system_id | uuid | FK systems RESTRICT | |
| group_id | uuid | FK station_groups SET NULL | 跨系統轉乘群組（BR-21） |
| name_zh | text | NOT NULL | 現行名稱 |
| name_en | text | | |
| operational_status | text | NOT NULL | BR-31 |
| opened_on / closed_on | date + precision | | |
| history_summary | text | | 車站歷史背景（需附來源） |
| confidence | text | NOT NULL | |

索引：`(system_id)`、`(group_id)`、`pg_trgm` GIN 於 `name_zh`（搜尋）。

### 4.5 `rail.station_sites` 站址
| 欄位 | 型別 | 約束 | 說明 |
|---|---|---|---|
| id | uuid | PK | |
| station_id | uuid | FK stations RESTRICT | |
| site_role | text | NOT NULL | BR-32 |
| label | text | | 例如「舊站（日治時期）」 |
| geom | geography(Point, 4326) | NULL 允許 | 位置不明時為 NULL |
| location_precision | text | NOT NULL | |
| address | text | | |
| county_code / town_code | text | | 行政區代碼（內政部代碼，Phase 2 確認來源） |
| valid_from / valid_to | date + precision | | 作為車站位置的期間（BR-33） |
| preservation_status | text | NOT NULL DEFAULT 'unknown' | |
| access_status | text | NOT NULL DEFAULT 'unknown' | |
| heritage_ref | text | | 國家文化資產網案號（若有） |
| confidence | text | NOT NULL | |
| notes | text | | |

約束與索引：
- 部分唯一索引：`UNIQUE (station_id) WHERE site_role = 'current'`（每站至多一個現行站址）。
- `GIST (geom)`：附近車站、地圖範圍查詢。
- `CHECK (location_precision = 'unknown') = (geom IS NULL)`。

### 4.6 `rail.station_aliases` 歷史名稱與別名
| 欄位 | 型別 | 約束 |
|---|---|---|
| id | uuid | PK |
| station_id | uuid | FK stations CASCADE（別名隨車站存在；車站本身不可刪） |
| name | text | NOT NULL |
| lang | text | DEFAULT 'zh-Hant' |
| alias_type | text | NOT NULL |
| valid_from / valid_to | date + precision | |
| source_note | text | |
| confidence | text | NOT NULL |

索引：`pg_trgm` GIN 於 `name`（歷史站名搜尋）。

### 4.7 `rail.station_groups` 轉乘群組
`id` PK、`code` UNIQUE、`name_zh`、`name_en`、`display_geom geography(Point)`（群組顯示點，可取成員站址中心）。

### 4.8 `rail.line_stations` 路線站序
| 欄位 | 型別 | 約束 |
|---|---|---|
| line_id | uuid | FK lines RESTRICT |
| variant | text | NOT NULL DEFAULT 'main'（BR-14 分岔型態） |
| seq | int | NOT NULL |
| station_id | uuid | FK stations RESTRICT |
| km_marker | numeric(8,3) | 官方里程（若有） |
| valid_from / valid_to | date | 站序有效期間（新設站、裁撤站） |

唯一：`(line_id, variant, seq, valid_from)`。實作以 uuid 為主鍵，並用 `UNIQUE NULLS NOT DISTINCT` 讓 `valid_from` 可為 NULL（D-45）；索引 `(station_id)`。

### 4.9 `rail.segments` 路段（相鄰兩站）
| 欄位 | 型別 | 約束 | 說明 |
|---|---|---|---|
| id | uuid | PK | |
| system_id | uuid | FK systems RESTRICT | |
| station_a_id / station_b_id | uuid | FK stations RESTRICT；CHECK `station_a_id < station_b_id` | 無方向性，以 uuid 排序正規化 |
| path_code | text | NOT NULL DEFAULT 'default' | 同兩站間有不同軌道路徑時區分 |
| length_m | int | | BR-13 |
| length_source | text | NOT NULL DEFAULT 'none' | |
| geom | geography(LineString, 4326) | | 可為 NULL（尚未切分線型）。Phase 3B 起 549 段皆有 OSM 線型（D-60） |
| status | text | NOT NULL | 營運狀態（§3 `operational_status`） |
| is_superseded | boolean | NOT NULL DEFAULT false | 已被拆分取代（BR-40），對照見 §4.11 |
| valid_from / valid_to | date | | |
| confidence | text | NOT NULL | |

唯一：`UNIQUE (system_id, station_a_id, station_b_id, path_code)`；索引：`GIST (geom)`。

### 4.10 `rail.line_segments` 路線組成路段
`line_id` FK、`variant`、`seq`、`segment_id` FK。PK `(line_id, variant, seq)`。共用路段可出現在多條路線（BR-12）。

### 4.11 `rail.segment_supersessions` 路段取代對照（BR-40）
`old_segment_id` FK、`new_segment_id` FK、`effective_on date`。PK `(old_segment_id, new_segment_id)`。統計時已搭乘舊路段視為已搭乘其所有新路段。

### 4.12 `rail.line_shapes` 路線線型（原 `railway_geometries`）
> Phase 3B 未使用此表：線型逐段存在 `rail.segments.geom`，網站讀取靜態匯出的線型檔（D-60）。表保留給日後整條路線的官方線型。

| 欄位 | 型別 | 說明 |
|---|---|---|
| id | uuid PK | |
| line_id | uuid FK lines RESTRICT | |
| variant | text | |
| geom | geography(MultiLineString, 4326) | 完整線型（來自官方 Shape 或 OSM） |
| simplified_geom | geometry(MultiLineString, 4326) | 低縮放層級用的簡化線型 |
| source_id | uuid FK ops.data_sources | |

> 設計理由：官方線型通常以「整條路線」提供，而完乘上色需要「路段」線型。保留整條線型作為底圖顯示與切分來源，路段線型由匯入程序依站點投影切分後存在 `segments.geom`。

---

## 5. 資料維護（`ops`）

### 5.1 `ops.data_sources`
`id`、`code` UNIQUE（例如 `tdx`、`osm`、`manual`）、`name`、`url`、`license`、`license_url`（D-41）、`attribution_text`、`default_confidence`、`access_notes`、`last_checked_on`、`sort_order`。內容來自版控種子檔 `supabase/seed/system/data-sources.json`。

### 5.2 `ops.import_runs`
`id`、`source_id` FK、`started_at`、`finished_at`、`status`（`running`、`succeeded`、`failed`、`dry_run`）、`params jsonb`、`source_snapshot_hash`、`stats jsonb`（新增／變更／未變／待審數）、`error text`、`triggered_by`。

### 5.3 `ops.source_records`（冪等匯入核心）
| 欄位 | 說明 |
|---|---|
| id | PK |
| source_id | FK data_sources |
| system_id | FK `rail.systems`（D-51）；業者（`operator`）以外必填 |
| entity_type | `station`、`line`、`line_station`、`segment`、`shape`… |
| external_id | 來源系統中的識別碼（例如官方站碼） |
| entity_id | 對應的 `rail` 內部 uuid |
| payload | jsonb，最近一次原始資料（不含機密） |
| payload_hash | text，sha256 |
| first_seen_run_id / last_seen_run_id | FK import_runs |
| missing_since_run_id | 來源中消失時記錄，不刪除主資料 |

唯一：`UNIQUE NULLS NOT DISTINCT (source_id, system_id, entity_type, external_id)`（D-51，`20261215000100_source_records_system.sql`）。同一來源底下不同系統可以使用相同的外部代碼（例如 OSM 範圍檔中台中綠線 `g` 與台北捷運松山新店線 `g`、高雄捷運與台北捷運的 `R10`），各自是不同的來源紀錄；匯入程式一律以「來源＋系統＋類型＋代碼」查找。

### 5.4 `ops.data_revisions`（修訂與人工審核）
`id`、`run_id` FK NULL（人工修訂為 NULL）、`entity_table`、`entity_id`、`change_type`（`insert`、`update`、`status_change`、`rename`、`relocate`、`merge`）、`before jsonb`、`after jsonb`、`reason`、`source_ref`、`review_status`、`reviewed_by`、`reviewed_at`、`created_at`。

### 5.5 匯入冪等流程
```mermaid
flowchart TD
    A[讀取來源資料] --> B{source_records 有<br/>source+system+type+external_id?}
    B -- 否 --> C[建立 data_revision insert<br/>依規則自動套用或待審]
    B -- 是 --> D{payload_hash 相同?}
    D -- 是 --> E[只更新 last_seen_run_id]
    D -- 否 --> F[比對差異]
    F --> G{差異類型}
    G -- 名稱改變 --> H[新增 station_alias former_name<br/>更新 name_zh，待審]
    G -- 座標大幅移動 --> I[待審：判斷是修正座標<br/>或遷站新增 site]
    G -- 一般欄位 --> J[自動套用並記 revision]
    K[來源中消失] --> L[標記 missing_since<br/>不刪除，待審是否裁撤]
```
規則：同一份來源快照重跑結果必須相同（冪等）；所有寫入 `rail` 的變更都留存 `data_revisions`；`confidence` 高的資料不會被低可信度來源自動覆寫。

---

## 6. 私人資料（`journal`）

### 6.1 帳號與共享空間
**`journal.profiles`**：`id uuid PK`（= `auth.users.id`，FK `ON DELETE CASCADE`）、`display_name NOT NULL`、`avatar_media_id`（FK media_assets SET NULL）、`preferences jsonb`（預設視角、地圖圖層）、`deactivated_at`。
> 帳號刪除採「匿名化」：保留 profile 列（display_name 改為「已刪除的成員」），以免破壞另一人的共同足跡歷史。見 [SECURITY.md](./SECURITY.md#8-資料匯出與刪除)。

**`journal.workspaces`**：`id`、`name`、`timezone DEFAULT 'Asia/Taipei'`、`currency DEFAULT 'TWD'`、`created_by`、時間戳。

**`journal.workspace_members`**：`workspace_id` FK CASCADE、`user_id` FK profiles RESTRICT、`role`、`member_color`、`joined_at`。PK `(workspace_id, user_id)`。

**`journal.workspace_invitations`**：`id`、`workspace_id` FK CASCADE、`token_hash text UNIQUE`（只存雜湊）、`invited_email`（選填）、`invited_by`、`expires_at`、`accepted_by`、`accepted_at`、`revoked_at`。邀請連結單次使用、預設 7 天到期。

### 6.2 旅行與造訪、乘車
**`journal.trips`**
| 欄位 | 型別 | 說明 |
|---|---|---|
| id, workspace_id | uuid | |
| title | text NOT NULL | |
| start_on / end_on | date | 可 NULL |
| start_precision / end_precision | text | BR-61 |
| summary | text | |
| cover_media_id | uuid FK media_assets SET NULL | |
| created_by, created_at, updated_at, deleted_at | | |
CHECK：`end_on IS NULL OR start_on IS NULL OR end_on >= start_on`。

**`journal.station_visits`**
| 欄位 | 型別 | 說明 |
|---|---|---|
| id, workspace_id | uuid | UNIQUE(id, workspace_id) 供複合 FK |
| trip_id | uuid FK trips SET NULL | |
| station_id | uuid FK rail.stations RESTRICT | |
| site_id | uuid FK rail.station_sites RESTRICT | 必須屬於 station_id（trigger 檢查） |
| visited_on | date | |
| date_precision | text NOT NULL | |
| visited_at | timestamptz | 精確時間（選填） |
| arrival_mode | text | 選填（BR-01） |
| note | text | |
| revisit_intent | text | |
| created_via | text | `quick`、`ride_form`、`backfill`、`import` |
| created_by, created_at, updated_at, deleted_at | | |
索引：`(workspace_id, station_id) WHERE deleted_at IS NULL`、`(workspace_id, visited_on)`。

**`journal.train_rides`**
`id`、`workspace_id`、`trip_id` FK SET NULL、`system_id` FK rail RESTRICT、`line_id` FK rail NULL（使用者選的路線提示）、`board_station_id`、`alight_station_id`（FK rail.stations RESTRICT）、`ride_on date`、`date_precision`、`depart_at`／`arrive_at timestamptz`、`train_no`、`train_type`、`seat_note`、`note`、稽核欄位、`deleted_at`。
**D-14（2026-12-15 定案）**：不限制上下車站不同；上下車同站時必須有經過其他車站的路徑。路徑連續性（從上車站接到下車站、不跳段）由 `journal.check_ride_path()` 在交易結束時（延遲 trigger）檢查。

**`journal.ride_segments`**
`ride_id`＋`workspace_id` 複合 FK → train_rides CASCADE、`seq int ≥ 1`、`segment_id` FK rail.segments RESTRICT、`direction`（`a_to_b`／`b_to_a`）。PK `(ride_id, seq)`。乘車一律存使用者選定的完整路段序列（BR-11）。

> **Phase 4 實際建立的 journal 表**（migration `20261216000100`～`0500`）：profiles、workspaces、workspace_members、workspace_invitations、trips（基礎）、trip_participants、station_visits、visit_participants、train_rides、ride_segments、ride_participants。生活紀錄、照片、貓咪、願望清單、成就等表在 Phase 5、6 建立。寫入一律透過 `journal.record_visit`、`update_visit`、`record_ride`、`update_ride`、`set_ride_deleted` 等 `security invoker` 函式，RLS 照常生效。

### 6.3 參與者表（共用模式）
`trip_participants`、`visit_participants`、`ride_participants`、`experience_participants`、`cat_encounter_participants` 結構相同：

| 欄位 | 約束 |
|---|---|
| {record}_id | 與 workspace_id 組成複合 FK → 主表 `(id, workspace_id)` ON DELETE CASCADE |
| workspace_id | |
| user_id | 與 workspace_id 組成複合 FK → `workspace_members (workspace_id, user_id)` RESTRICT |

PK `({record}_id, user_id)`；索引 `(workspace_id, user_id)`。
「至少 1 位參與者」由應用層交易與延遲約束 trigger（`DEFERRABLE INITIALLY DEFERRED`）共同保證。

### 6.4 生活圖鑑
**`journal.experience_categories`**
`id`、`workspace_id` NULL（NULL = 系統預設分類，所有空間共用、唯讀）、`key`、`name_zh`、`icon`（Lucide 名稱）、`color`、`field_schema jsonb`（補充欄位定義，見 §6.5）、`sort_order`、`archived_at`。
UNIQUE `(coalesce(workspace_id, '00000000-0000-0000-0000-000000000000'), key)`。

預設分類（seed，非虛構資料）：`food` 美食、`drink` 咖啡及飲品、`shopping` 購物、`souvenir` 紀念品、`course` 課程、`craft` 手作體驗、`attraction` 景點、`culture` 文化活動、`nature` 自然探索、`lodging` 住宿、`rail_memorabilia` 鐵道紀念物、`other` 其他。

**`journal.places`**（私人地點，屬於 workspace）
`id`、`workspace_id`、`name NOT NULL`、`address`、`geom geography(Point)`、`google_maps_url`、`website_url`、`nearest_station_id` FK rail NULL、`note`。索引 `GIST (geom)`。

**`journal.experiences`**
| 欄位 | 型別 | 說明 |
|---|---|---|
| id, workspace_id | uuid | |
| category_id | uuid FK experience_categories RESTRICT | |
| title | text NOT NULL | 名稱（唯一必填文字欄位） |
| occurred_on + date_precision | | |
| trip_id | FK trips SET NULL | |
| visit_id | FK station_visits SET NULL | BR-04 深度探索依據 |
| place_id | FK places SET NULL | |
| geom | geography(Point) | 實際座標（選填；未填用 place） |
| rating | smallint CHECK 1–5 | 共同評價（個人評價見 reviews） |
| revisit_intent | text | |
| details | jsonb NOT NULL DEFAULT '{}' | 類型專屬欄位，依 field_schema 以 Zod 驗證 |
| external_url / video_url | text | |
| note | text | |
| 稽核欄位、deleted_at | | |

**`journal.experience_items`**（購買品項、推薦品項、作品）
`id`、`experience_id` FK CASCADE、`name NOT NULL`、`quantity numeric`、`unit_price numeric(12,2)`、`currency`、`note`、`sort_order`。（BR-70：不計入花費總額）

**`journal.tags`**：`id`、`workspace_id`、`name`；UNIQUE `(workspace_id, lower(name))`。
**`journal.experience_tags`**：`experience_id` FK CASCADE、`tag_id` FK CASCADE；PK 兩者。

**`journal.reviews`**（個人心得與評價；每人每對象一筆）
`id`、`workspace_id`、`author_id` FK profiles、`trip_id`／`visit_id`／`ride_id`／`experience_id`（皆 NULL 可、FK CASCADE）、`rating smallint`、`body text`、`revisit_intent`、時間戳。
CHECK `num_nonnulls(trip_id, visit_id, ride_id, experience_id) = 1`；部分唯一索引確保每人每對象一筆。

### 6.5 類型專屬欄位（`field_schema`）
以 JSON 描述欄位，前端依此產生表單、後端以對應 Zod schema 驗證：
| 分類 | 補充欄位（全部選填） |
|---|---|
| 美食 | dish_names[]、restaurant_name、recommended_items[] |
| 購物／紀念品 | 由 experience_items 記錄商品、數量、價格 |
| 課程 | learning_content、teacher、duration_hours、output_work |
| 手作體驗 | work_name、materials[]、process_note |
| 自然探索 | species[]、landscape、observation_note |
| 住宿 | nights、room_type |
自訂分類可定義自己的 field_schema（Phase 5 限制可用欄位型別：text、number、date、list、boolean）。

### 6.6 花費
**`journal.expenses`**
`id`、`workspace_id`、`trip_id` FK SET NULL、`experience_id` FK SET NULL、`ride_id` FK SET NULL、`spent_on` + precision、`amount numeric(12,2) NOT NULL CHECK >= 0`、`currency DEFAULT 'TWD'`、`amount_twd numeric(12,2)`、`label`、`paid_by` FK profiles NULL、`note`、時間戳。

### 6.7 媒體
**`journal.media_assets`**
| 欄位 | 說明 |
|---|---|
| id, workspace_id | |
| storage_provider | `supabase` 或 `r2` |
| bucket, object_key | 私有 bucket，路徑 `{workspace_id}/{yyyy}/{uuid}.{ext}` |
| mime_type, byte_size, width, height | |
| sha256 | 去重與備份校驗 |
| taken_at | 拍攝時間（由 EXIF 讀出後保留，可修改） |
| exif_stripped | boolean，上傳後是否已移除 EXIF |
| gps_retained | boolean，使用者是否選擇保留座標 |
| geom | geography(Point)，僅在 gps_retained 為 true 時儲存 |
| caption | |
| uploaded_by, created_at, deleted_at | |

**`journal.media_links`**：`id`、`media_id` FK CASCADE、`trip_id`／`visit_id`／`ride_id`／`experience_id`／`cat_id`／`cat_encounter_id`（擇一，CHECK `num_nonnulls(...) = 1`）、`sort_order`、`is_cover`。
> 貓咪照片沿用同一套媒體系統，不另建照片儲存（§6.10）。

### 6.8 願望清單
**`journal.wishlist_items`**
`id`、`workspace_id`、`kind`、`station_id` FK rail NULL、`line_id` FK rail NULL、`place_id` FK places NULL、`category_id` FK NULL、`title`、`note`、`priority smallint`、`status`、`added_by`、`fulfilled_trip_id`／`fulfilled_visit_id`／`fulfilled_experience_id`（完成後轉換的正式紀錄）、`fulfilled_at`、時間戳。
CHECK：`kind = 'station'` 時 `station_id` 必填；`kind = 'line'` 時 `line_id` 必填。

### 6.9 成就
**`journal.achievement_definitions`**（系統定義，seed 管理，全域唯讀）
`code PK`、`name_zh`、`description`、`rule_type`（`station_count`、`system_completion`、`line_completion`、`segment_completion`、`county_count`、`experience_count`、`joint_trip_count`、`cat_count`、`cat_station_count`、`cat_max_encounters`、`cat_photo_count`、`cat_county_count`…）、`rule_params jsonb`、`perspective_scope`（`individual`、`joint`、`any`）、`tier`、`icon`。

**`journal.achievement_unlocks`**
`id`、`workspace_id`、`achievement_code` FK、`perspective`（`user:{uuid}`／`any`／`joint`）、`first_unlocked_at`、`invalidated_at`、`evidence jsonb`。UNIQUE `(workspace_id, achievement_code, perspective)`。（BR-81）

### 6.10 鐵道貓咪圖鑑
> 業務規則 BR-100～BR-112（[BUSINESS_RULES.md §11](./BUSINESS_RULES.md#11-鐵道貓咪圖鑑)）；模組規格 [modules/RAILWAY_CATS.md](./modules/RAILWAY_CATS.md)。所有表 RLS 同 [SECURITY.md §4.3](./SECURITY.md#43-政策範本每張-journal-主表)。

**`journal.cats`**（貓咪個體）
| 欄位 | 型別 | 約束／說明 |
|---|---|---|
| id, workspace_id | uuid | UNIQUE(id, workspace_id) 供複合 FK |
| collection_no | int | 確認身分時取號（每空間計數器 `journal.workspace_counters`，以 `UPDATE … RETURNING` 取號避免併發重號）；`unconfirmed` 時為 NULL；UNIQUE `(workspace_id, collection_no)`；永不重用（BR-102） |
| nickname | text NOT NULL | 暱稱或暫稱 |
| identity_status | text NOT NULL DEFAULT 'confirmed' | CHECK：`confirmed` 時 collection_no 必填；`merged` 時 merged_into_cat_id 必填 |
| merged_into_cat_id | uuid FK cats RESTRICT | 合併目標；CHECK ≠ id |
| cover_media_id | uuid FK media_assets SET NULL | 封面 |
| coat_colors | text[] NOT NULL DEFAULT '{}' | 元素須屬 `cat_coat_color` |
| pattern_note | text | 花紋描述 |
| distinguishing_marks | text | 外觀辨識特徵 |
| sex | text NOT NULL DEFAULT 'unknown' | |
| personality_note | text | 個性觀察 |
| cat_role | text NOT NULL DEFAULT 'unknown' | 身分 |
| note | text | 備註 |
| confirmed_at | timestamptz | 確認身分時間 |
| 稽核欄位、deleted_at | | |

> **不儲存**首次／最近相遇日期、相遇次數（BR-101），由 `cat_summary` 函式計算。

**`journal.workspace_counters`**（取號用）：`workspace_id` + `counter_key`（例如 `cat_collection_no`）PK、`last_value int`。只在取號時遞增，不因刪除或合併回收。

**`journal.cat_encounters`**（相遇紀錄）
| 欄位 | 型別 | 約束／說明 |
|---|---|---|
| id, workspace_id | uuid | UNIQUE(id, workspace_id) |
| cat_id | uuid NOT NULL | 複合 FK `(cat_id, workspace_id)` → cats RESTRICT |
| encountered_on | date | |
| date_precision | text NOT NULL | BR-61 |
| encountered_at | timestamptz | 精確時間（選填） |
| station_id | uuid FK rail.stations RESTRICT | 選填 |
| site_id | uuid FK rail.station_sites RESTRICT | 選填；須屬於 station_id（trigger） |
| trip_id | uuid FK trips SET NULL | |
| visit_id | uuid FK station_visits SET NULL | 填寫時 station_id 須與該造訪一致（trigger） |
| place_id | uuid FK places SET NULL | |
| geom | geography(Point, 4326) | 精確相遇座標（私人，BR-111） |
| location_label | text | 地點文字描述 |
| observation | text | 當日觀察 |
| story | text | 相遇故事 |
| created_via | text NOT NULL | `cat_encounter_via` |
| 稽核欄位、deleted_at | | |

**`journal.cat_encounter_participants`**：沿用 §6.3 參與者模式（`encounter_id`、`workspace_id`、`user_id`）。

**`journal.cat_station_associations`**（手動常駐車站，BR-106）
`cat_id` FK CASCADE、`station_id` FK rail.stations RESTRICT、`workspace_id`、`association_type`、`note`、`created_by`、`created_at`。PK `(cat_id, station_id)`。**不參與統計。**

**`journal.cat_favorites`**（每人最愛，BR-105）
`cat_id`、`workspace_id`、`user_id`（複合 FK → workspace_members）、`created_at`。PK `(cat_id, user_id)`。

**`journal.cat_merges`**（合併與復原，BR-104）
| 欄位 | 說明 |
|---|---|
| id, workspace_id | |
| source_cat_id / target_cat_id | FK cats RESTRICT；CHECK 不相同 |
| merged_by, merged_at | |
| snapshot | jsonb NOT NULL：來源貓合併前欄位、被移動的 encounter id 清單、media_links id 清單、去重而刪除的 favorites／associations、帶入目標貓的欄位與原值 |
| undone_by, undone_at | 復原時填寫 |

部分唯一索引：`UNIQUE (source_cat_id) WHERE undone_at IS NULL`（一隻貓同時只能有一筆有效合併）。

**統計推導**：`cat_summary(ws, users, mode)` 回傳每隻貓的 first_on、last_on、encounter_count、station_ids；`cat_stats(...)` 見 §8。

---

## 7. 刪除規則總表

| 父 → 子 | 規則 | 理由 |
|---|---|---|
| `rail.*` ← `journal.*` | RESTRICT | 主資料不可破壞私人紀錄（BR-40） |
| workspaces → 所有 journal 子表 | CASCADE | 刪除共享空間 = 刪除全部私人資料（需先匯出、二次確認） |
| trips → visits/rides/experiences/expenses | SET NULL | 刪除旅行不刪除其中紀錄 |
| station_visits → experiences.visit_id | SET NULL | 深度探索狀態會隨之改變 |
| 主表 → participants、ride_segments、experience_items、experience_tags、media_links、reviews | CASCADE | 依附資料 |
| media_assets → media_links | CASCADE；Storage 物件由背景作業清除 | |
| profiles → participants | RESTRICT | 帳號刪除採匿名化 |
| cats → cat_encounters | RESTRICT | 有相遇的貓不可硬刪除；使用者刪除貓咪時連同其相遇一起軟刪除（同一交易） |
| cats → cat_station_associations、cat_favorites、media_links | CASCADE | 依附資料 |
| cat_encounters → cat_encounter_participants、media_links | CASCADE | 依附資料 |
| trips／station_visits／places → cat_encounters | SET NULL | 刪除旅行或造訪不刪除相遇 |
| cats → cat_merges | RESTRICT | 合併歷史保留以供復原 |

軟刪除項目在 30 天內可復原；排程清除時才觸發上述實際刪除。

---

## 8. 統計計算（View／函式草案）

> Phase 4 起實作為 `journal` schema 下的 SQL 函式，皆 `security_invoker`，參數含 `workspace_id`、`users uuid[]`、`mode ('any'|'all')`。

| 函式 | 回傳 | 對應規則 |
|---|---|---|
| `qualifying_visits(ws, users, mode)` | 符合視角的造訪（未刪除） | BR-51 |
| `station_status(ws, users, mode)` | station_id、status、first_on、last_on、visit_count | BR-04、BR-06 |
| `ridden_segments(ws, users, mode)` | segment_id、ride_count、展開 supersession | BR-12、BR-40 |
| `system_completion(ws, users, mode, include_all)` | 系統、分子、分母、比例 | BR-34、BR-35 |
| `line_completion(...)` | 系統代碼、路線代碼、路線車站造訪率、路段完乘率（路線代碼只在系統內唯一，須以「系統／路線」為鍵，D-61） | BR-12 |
| `mileage(...)` | cumulative_m、unique_m、missing_length_count | BR-13 |
| `historical_exploration(...)` | 合格歷史站址分子／分母 | BR-35 |
| `county_exploration(...)` | 縣市數 | 依現行站址 county_code |
| `cat_summary(ws, users, mode)` | 每隻貓的首次／最近相遇、相遇次數、遇見車站 | BR-101 |
| `cat_stats(ws, users, mode, year?)` | 不重複收藏數、累計相遇、遇貓車站數、各縣市收藏數、共同相遇、最常遇見、年度回顧 | BR-109 |
| `yearly_summary(ws, year)` | 年度回顧所需數值 | BR-61 |

「兩人共同」模式 SQL 概念：
```sql
-- mode = 'all'：參與者集合包含所有指定使用者
SELECT v.*
FROM journal.station_visits v
WHERE v.workspace_id = $1 AND v.deleted_at IS NULL
  AND (SELECT count(DISTINCT p.user_id)
       FROM journal.visit_participants p
       WHERE p.visit_id = v.id AND p.user_id = ANY($2)) = cardinality($2);
```

---

## 9. 索引摘要

| 用途 | 索引 |
|---|---|
| 地圖範圍、附近車站 | `GIST(rail.station_sites.geom)`、`GIST(rail.segments.geom)`、`GIST(journal.places.geom)` |
| 站名、歷史站名搜尋 | `GIN(name_zh gin_trgm_ops)`、`GIN(station_aliases.name gin_trgm_ops)` |
| 冪等匯入 | `UNIQUE NULLS NOT DISTINCT(ops.source_records(source_id, system_id, entity_type, external_id))`（D-51） |
| 狀態計算 | `journal.station_visits(workspace_id, station_id)`、`journal.visit_participants(workspace_id, user_id)` |
| 時間軸 | `(workspace_id, visited_on)`、`(workspace_id, occurred_on)`、`(workspace_id, ride_on)`、`(workspace_id, encountered_on)` |
| 貓咪 | `cat_encounters(workspace_id, cat_id) WHERE deleted_at IS NULL`、`cat_encounters(workspace_id, station_id)`、`GIN(cats.coat_colors)`、`UNIQUE(cats(workspace_id, collection_no))` |

---

## 10. Migration 與相容性策略（Phase 2 起適用）

1. 使用 Supabase CLI，migration 檔放 `supabase/migrations/`，檔名時間戳排序，**只新增不修改**已推送的 migration。
2. 破壞性變更採「擴充 → 遷移資料 → 收縮」三步，至少跨兩次部署。
3. 每次 migration 前先在本機或預覽專案執行；正式套用前先手動備份（見 [SECURITY.md](./SECURITY.md#9-備份與還原)）。
4. 每個 migration 附回滾說明（下行 SQL 或還原程序）。
5. 種子資料分兩類：`seed/system`（分類、成就定義、資料來源；可進版控）與鐵道主資料（由匯入程序產生，不手寫）。示範資料（Demo）一律不進正式資料庫。

### 10.1 Phase 2A 已建立的 Migration
| 檔案 | 內容 |
|---|---|
| `20261214000100_rail_ops_foundation.sql` | postgis、pg_trgm（`extensions` schema）、`rail`／`ops` schema、`updated_at` trigger 函式 |
| `20261214000200_ops_tables.sql` | §5 四張表 |
| `20261214000300_rail_tables.sql` | §4 十二張表、站址與路段約束、`code` 不可變更 trigger |
| `20261214000400_rail_ops_grants.sql` | 權限與 RLS（SECURITY §4） |

- 本機：`npm run db:local -- start`（容器內拋棄式 PostgreSQL + PostGIS）→ `npm run db:reset`（移除 `rail`／`ops` 後依序套用全部 migration 與系統種子；只接受 localhost）→ `npm run test:db`。
- 系統種子：`npm run db:seed`（`ops.data_sources`、`rail.operators`、`rail.systems`，以 `code` upsert，可重複執行）。
- 套用到 Supabase（Phase 3，使用者建立專案後，D-18）：雲端開發環境無法直連資料庫（D-47），`supabase db push` 只能在可直連的環境執行；預設做法是在 SQL Editor 依序執行；Supabase 已內建 API 角色與 `extensions` schema，**不要**執行 `scripts/db/bootstrap-local.sql`。另需在 API 設定的 Exposed schemas 加入 `rail`（不加 `ops`）。
- PostGIS 必須安裝在 `extensions` schema，且安裝後無法搬移。套用前**不要**先在 Supabase 後台把 PostGIS 啟用到 `public`；若已啟用，第一個 migration 會以中文訊息停下，需先移除再套用。CI 使用的 `postgis/postgis` 映像檔預裝在 `public`，因此 CI 會先移除再套用。
- 之後新增 `rail` 表時，須在 migration 內自行 `enable row level security` 並建立 SELECT policy（預設權限只處理 GRANT，不會自動啟用 RLS）。
