# 安全與隱私設計（SECURITY）

> 本網站預設**完全私人**：沒有公開頁面、沒有公開註冊、沒有社群功能。
> 資料表定義見 [DATABASE.md](./DATABASE.md)；路由權限見 [ROUTES.md](./ROUTES.md)。

---

## 1. 威脅模型摘要

| 風險 | 影響 | 主要對策 |
|---|---|---|
| 未登入者讀取私人資料 | 隱私外洩 | 所有頁面與 API 預設需登入；RLS 預設拒絕 |
| 非成員猜到資源 ID | 隱私外洩 | RLS 以 workspace 成員資格判斷，不依賴 ID 難猜 |
| 照片網址外流 | 照片外洩 | 私有 bucket + 短效簽名網址，不使用公開網址 |
| 照片 EXIF 洩漏住家位置 | 位置外洩 | 上傳時預設移除 EXIF GPS |
| API 金鑰提交至 Git | 金鑰濫用、費用 | `.gitignore`、環境變數、提交前檢查 |
| 秘密金鑰（secret key，舊稱 service role key）外洩到瀏覽器 | 全資料庫失守 | 只在伺服器端與部署腳本使用，不加 `NEXT_PUBLIC_` 前綴 |
| 邀請連結被轉傳 | 陌生人加入 | 單次使用、7 天到期、可撤銷、只存雜湊 |
| 雲端免費方案無備份 | 資料遺失 | 自行排程匯出（§9） |
| 帳號被盜 | 資料被刪 | 軟刪除 30 天、定期備份、重要操作二次確認 |

---

## 2. 帳號與身分

1. 使用 **Supabase Auth**，兩人各自獨立帳號。
2. **關閉公開註冊**（Supabase 專案設定 `Disable signups`），新帳號只能透過邀請流程建立。（D-20）
3. 登入方式：**Email 6 位數驗證碼**（Supabase Auth OTP，`shouldCreateUser: false`），信件範本只含驗證碼、不含登入連結（`supabase/templates/otp.html`）；不加 Google 登入（D-20）。正式環境寄信方式見 D-62：Supabase 內建寄信只寄給專案團隊成員、每小時 2 封。
4. Session 以 `@supabase/ssr` 的 HTTP-only cookie 管理；伺服器端每次請求以 `supabase.auth.getUser()` 驗證，不信任僅由客戶端傳來的使用者資訊。
5. 不使用示範登入、共用帳號或硬編碼帳號代替正式權限機制。

---

## 3. 邀請制共享空間

```mermaid
sequenceDiagram
    participant A as 成員 A（owner）
    participant S as 伺服器（Server Action）
    participant DB as Supabase
    participant B as 受邀者 B
    A->>S: 建立邀請
    S->>DB: 產生隨機 token，只存 sha256 雜湊、到期時間
    S-->>A: 顯示邀請連結（僅此一次）
    A-->>B: 私下傳送連結
    B->>S: 開啟 /invite/[token]
    S->>DB: 驗證雜湊、未過期、未使用、未撤銷
    S-->>B: 要求登入或以 email 建立帳號
    B->>S: 完成登入
    S->>DB: 交易：加入 workspace_members、標記邀請已使用
```

- 第一位使用者（owner）的帳號與共享空間由初始化指令 `npm run bootstrap:owner` 建立（正式環境以手動執行的 GitHub Actions「建立第一位使用者」執行，資料全部來自 Secrets，見 [DEPLOYMENT.md](./DEPLOYMENT.md)），不提供公開註冊頁。
- 實作（Phase 4）：受邀者在 `/invite/[token]` 輸入名稱與 Email → 伺服器以 service role 建立帳號並寄出驗證碼 → 輸入驗證碼後，在同一交易內加入空間並標記邀請已使用。邀請連結只在建立時顯示一次，預設 7 天到期。
- 邀請只能由 `owner` 建立與撤銷。

---

## 4. Row Level Security（RLS）

### 4.1 原則
- 所有 `journal` 表**啟用 RLS 並 FORCE**；沒有政策 = 拒絕。
- `rail` 表啟用 RLS：`authenticated` 角色只有 `SELECT`；寫入只透過 service role（匯入程序）。
- `ops` schema 不暴露給 PostgREST API；只有匯入程序可存取。
- `anon` 角色對所有 schema **無任何權限**（網站沒有公開資料）。
- Phase 2A 實作：`supabase/migrations/20261214000400_rail_ops_grants.sql`。`ops` 另外啟用 RLS 且不建立任何 policy（萬一誤加入 API 也讀不到）；`rail` 每張表有 `select to authenticated using (true)` policy。由 `tests/db/schema.test.ts` 以 `set role` 模擬各角色驗證（驗收 2-2）。
- 資料來源頁不讀 `ops`，改讀版控種子檔（D-41）。

### 4.2 共用輔助函式
```sql
create or replace function journal.is_workspace_member(ws uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from journal.workspace_members m
    where m.workspace_id = ws and m.user_id = (select auth.uid())
  );
$$;
```
> `security definer` 函式需設定空 `search_path` 並限制 `EXECUTE` 權限給 `authenticated`，避免繞過。

### 4.3 政策範本（每張 journal 主表）
```sql
alter table journal.station_visits enable row level security;
alter table journal.station_visits force row level security;

create policy visits_select on journal.station_visits
  for select to authenticated
  using (journal.is_workspace_member(workspace_id));

create policy visits_insert on journal.station_visits
  for insert to authenticated
  with check (journal.is_workspace_member(workspace_id)
              and created_by = (select auth.uid()));

create policy visits_update on journal.station_visits
  for update to authenticated
  using (journal.is_workspace_member(workspace_id))
  with check (journal.is_workspace_member(workspace_id));

create policy visits_delete on journal.station_visits
  for delete to authenticated
  using (journal.is_workspace_member(workspace_id));
```
- 兩位成員對共享空間內資料有**相同的讀寫權限**（共同維護）。
- 例外：`reviews`（個人心得）與 `cat_favorites`（個人最愛）只有本人可新增／修改／刪除，成員皆可讀；`workspace_invitations` 只有 owner 可建立；`profiles` 只有本人可修改。
- 參與者表另以複合外鍵保證參與者是空間成員（[DATABASE.md §6.3](./DATABASE.md#63-參與者表共用模式)）。

### 4.4 RLS 測試（Phase 4 必備）
以 Vitest + 本機 Supabase 建立三個測試帳號：成員 A、成員 B、非成員 C，以及未登入。驗證每張 journal 表：C 與未登入者讀寫皆被拒，A/B 可讀寫。詳見 [ACCEPTANCE_TESTS.md](./ACCEPTANCE_TESTS.md#phase-4登入共享空間解鎖與乘車)。

---

## 5. 位置隱私

1. **不持續追蹤位置**：只在使用者按下「附近車站」時呼叫一次 `navigator.geolocation.getCurrentPosition`，不使用 `watchPosition`，不在背景執行。
2. 使用者目前位置**不寫入資料庫**、不送至第三方，只在瀏覽器中用來查詢附近車站（查詢參數送至自己的伺服器，伺服器不記錄）。
3. 造訪紀錄的座標來自主資料站址，而非使用者裝置定位。
4. 生活紀錄的地點座標為使用者主動輸入或選擇。
5. 伺服器日誌不得記錄座標查詢參數。

---

## 6. 照片與媒體

### 6.1 儲存
- 私有 bucket（Supabase Storage，D-07），路徑 `{workspace_id}/{yyyy}/{uuid}.{ext}`。
- Storage 政策：只有路徑第一段 `workspace_id` 屬於自己所屬空間的成員可讀寫。
- 不產生公開網址；畫面以伺服器簽發的**短效簽名網址**（建議 1 小時內）顯示。

### 6.2 上傳流程
1. 客戶端選擇照片 → 瀏覽器端壓縮（長邊上限與品質於 Phase 5 定案）。
2. **預設移除 EXIF GPS 與裝置序號**；保留拍攝時間（讀出後寫入 `media_assets.taken_at`）。
3. 使用者可針對單張選擇「保留拍攝位置」，座標另存於 `media_assets.geom`（受 RLS 保護），檔案本身仍移除 EXIF。
4. 伺服器簽發上傳 URL 前驗證成員資格、檔案類型（白名單 JPEG/PNG/WebP/HEIC）與大小上限。
5. 上傳完成後記錄 sha256，避免重複上傳並供備份校驗。

### 6.3 禁止
- 正式照片不得提交至 Git，不得放在 `public/`。
- 測試只使用自行產生的無個資測試圖片。

---

## 7. API 金鑰與機密管理

| 機密 | 存放位置 | 可見範圍 |
|---|---|---|
| `SUPABASE_URL`、`SUPABASE_PUBLISHABLE_KEY`（舊稱 anon key） | Vercel 伺服器環境變數（不加 `NEXT_PUBLIC_`，D-61） | 僅伺服器；私人資料一律由伺服器讀寫，瀏覽器不直接連 Supabase |
| `SUPABASE_SECRET_KEY`（舊稱 service role key） | Vercel 伺服器環境變數、GitHub Actions Secrets | 僅伺服器（邀請接受）、`bootstrap:owner` |
| TDX client_id / client_secret | Claude Code 雲端環境秘密或 GitHub Actions Secrets | 僅匯入腳本 |
| 資料庫連線字串 `DATABASE_URL`（Phase 2 匯入腳本） | 雲端環境秘密；本機與 CI 只用拋棄式資料庫（無密碼或測試密碼） | 僅匯入腳本與資料庫測試；網站程式不使用 |
| 正式資料庫 Session pooler 連線字串 `SUPABASE_DB_URL`（Phase 4） | GitHub Actions Secrets（使用者本人設定） | 僅手動執行的「套用資料庫」工作流程 |
| `OWNER_EMAIL`、`OWNER_NAME`、`WORKSPACE_NAME`（Phase 4） | GitHub Actions Secrets | 僅手動執行的「建立第一位使用者」工作流程 |
| `BACKUP_PASSPHRASE`（Phase 4） | GitHub Actions Secrets；使用者另存於自己的密碼管理工具 | 僅「備份私人資料」「還原私人資料」工作流程 |
| Gmail 應用程式密碼（寄驗證碼，D-62） | **只在 Supabase 後台 SMTP 設定** | Supabase Auth 寄信；不進 GitHub、Vercel 或任何檔案 |
| R2 金鑰（若採用） | 伺服器環境變數 | 僅伺服器 |

- Repo 只提交 `.env.example`（只有變數名稱，無值）。
- **本 repo 是公開的**：GitHub Actions 的執行紀錄與附件所有人都看得到。工作流程不接受 Email、名字等輸入欄位（輸入值會出現在紀錄），一律使用 Secrets（GitHub 會自動遮蔽）；程式不得在紀錄中印出私人資料或識別碼；任何資料庫備份附件都必須先加密（D-17）。
- CI 與容器內的 E2E 只連本機 Supabase（`npx supabase start`），使用 Supabase CLI 的本機預設金鑰與虛構帳號 `owner@example.test`，不接觸正式專案。
- Phase 1 起加入提交前機密掃描（例如 gitleaks 於 CI），Phase 7 驗收。
- 金鑰外洩處理：立即在供應商後台撤銷並重新產生，檢查 Git 歷史，必要時改寫歷史並通知使用者。

---

## 8. 資料匯出與刪除

### 8.1 匯出（Phase 7，資料可攜性）
- 一鍵匯出整個共享空間：JSON（完整結構）+ CSV（造訪、乘車、生活紀錄、花費）+ 照片原檔 ZIP。
- 匯出內容中的鐵道主資料以 `station.code` 與名稱表示，即使未來主資料變動仍可辨識。
- 匯出含貓咪精確相遇座標時，匯出前提示使用者，並提供「不含精確座標」選項（BR-111）。
- 匯出檔只能由成員下載，下載連結短效。

### 8.2 刪除
- 單筆紀錄：軟刪除，30 天內可在「最近刪除」復原，之後永久刪除（含 Storage 物件）。
- 帳號刪除：匿名化 profile、移除登入身分、保留其作為參與者的歷史（避免破壞另一人的共同足跡），並移除其個人心得（可選擇保留）。流程需二次確認。
- 共享空間刪除：需兩次確認並先提示匯出，刪除所有私人資料與照片。

---

## 9. 備份與還原

| 項目 | 方式 | 頻率 | 備註 |
|---|---|---|---|
| 資料庫 | `pg_dump`（GitHub Actions 排程，Session pooler 連線字串存於 Secret），AES-256 加密附件 | 每週一，重要匯入前手動加做 | Supabase Free 方案**沒有自動備份**（官方文件建議自行定期匯出）；Pro 方案每日備份保留 7 天 |
| 照片 | 物件同步至第二個私有儲存位置 | 每月 | 以 sha256 校驗 |
| 應用匯出 | §8.1 匯出 | 使用者自行，建議每季 | 存於使用者自己的雲端硬碟 |

- 備份檔**不得**存放在 Git repo 或未加密存放在公開位置。D-17 定案：每週 GitHub Actions 匯出 `auth.users`、`auth.identities`、`journal`，以 AES-256（gpg）加密後存成工作流程附件（90 天），使用者每月下載存到自己的雲端硬碟；還原以手動工作流程進行，只能還原到空的資料庫。步驟見 [DEPLOYMENT.md §6](./DEPLOYMENT.md)。
- 還原演練：Phase 7 必須實際從備份還原到一個空的測試專案並比對筆數（[ACCEPTANCE_TESTS.md](./ACCEPTANCE_TESTS.md#phase-7統計pwa備份安全部署)）。

---

## 10. 存取限制總結

| 對象 | 可存取 |
|---|---|
| 未登入使用者 | 只有 `/login`、`/invite/[token]`、`/auth/*`、靜態資源、`/api/health` |
| 已登入但非任何空間成員 | 只能看到「等待邀請」頁面；所有 journal 資料被 RLS 拒絕 |
| 共享空間成員 | 該空間全部資料讀寫；鐵道主資料唯讀 |
| 匯入程序（service role） | `rail`、`ops` 讀寫；不讀取 `journal` |

---

## 11. 其他安全措施
- 所有表單輸入以 Zod 在伺服器端驗證（客戶端驗證僅為體驗）。
- Server Actions 一律在伺服器端重新檢查成員資格，不僅依賴 RLS。
- 設定安全標頭：CSP（限制圖片來源為自家網域與 Storage 網域、圖磚網域）、`X-Content-Type-Options`、`Referrer-Policy: strict-origin-when-cross-origin`、`Permissions-Policy`（geolocation 限 self）。
- 搜尋引擎：`robots.txt` 全站 `Disallow`、頁面加 `noindex`。
- 相依套件：Dependabot 或定期 `npm audit`（Phase 7 驗收）。

---

## 12. 鐵道貓咪圖鑑
> 規則見 [BUSINESS_RULES.md BR-110、BR-111](./BUSINESS_RULES.md#br-111-位置隱私)；資料表見 [DATABASE.md §6.10](./DATABASE.md#610-鐵道貓咪圖鑑)。

1. `cats`、`cat_encounters`、`cat_encounter_participants`、`cat_station_associations`、`cat_favorites`、`cat_merges`、`workspace_counters` 全部啟用並 FORCE RLS，套用 §4.3 範本，納入 Phase 4 起的 RLS 自動測試（自動列舉所有 journal 表）。
2. 合併與復原只透過 Server Action 在單一交易中執行，並在伺服器端再次檢查兩隻貓屬於同一空間。
3. **精確相遇座標**：地圖貓咪圖層只回傳「車站 → 貓咪數」，不回傳精確座標；精確座標只在詳情頁由成員查看。
4. 貓咪照片沿用 §6 的私有儲存、簽名網址與 EXIF GPS 預設移除。
5. **未來 AI 辨識**（目前不實作，D-31）：啟用前必須另行評估照片是否離開自己的儲存空間、服務條款與費用，並取得兩位使用者同意；辨識結果只能作為建議，不得自動合併個體。
