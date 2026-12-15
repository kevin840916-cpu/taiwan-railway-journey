# 架構決策紀錄（DECISIONS）

> 格式：每項決策有編號、狀態、背景、決定、理由、影響。編號不可重用。
> 狀態：✅ **已確認**（使用者需求已指定）｜🟢 **推薦（可逆）**（Phase 0 依合理假設採用，可推翻）｜🟡 **待確認**（需使用者決定，在指定 Phase 前確認）｜⛔ 已廢止
> `A-xx` 為 Phase 0 為了完成規劃而採用的**假設**，若不成立需回頭修正相關文件。

---

## 決策總表

| 編號 | 主題 | 狀態 | 需確認時點 |
|---|---|---|---|
| D-01 | 私人 Web App、Mobile First、PWA 取代原生 App | ✅ | — |
| D-02 | Next.js App Router + TypeScript | 🟢 | Phase 1 |
| D-03 | Tailwind CSS v4 + shadcn/ui + Lucide | 🟢 | Phase 1 |
| D-04 | MapLibre GL JS + GeoJSON 鐵道圖層 | 🟢 | Phase 3 |
| D-05 | Supabase（PostgreSQL + PostGIS + Auth + RLS） | 🟢 | Phase 2 |
| D-06 | Vercel Hobby 部署 | 🟢 | Phase 7 |
| D-07 | 照片儲存：依 D-46 只在免費選項中決定 | 🟡 | Phase 5 前 |
| D-08 | 三個 schema：`rail`／`journal`／`ops` | 🟢 | Phase 2 |
| D-09 | uuid 主鍵 + 永久車站 `code` | 🟢 | Phase 2 |
| D-10 | 統計以 SQL 函式即時計算 | 🟢 | Phase 4 |
| D-11 | 主資料來源：~~TDX 為主~~ → 改為不需金鑰的開放資料為主（D-48） | ✅ | — |
| D-12 | 列舉值實作：`text + CHECK` | 🟢 | Phase 2 |
| D-13 | 底圖圖磚方案 | 🟡 | Phase 3 |
| D-14 | 環狀線起訖同站的乘車 | 🟡 | Phase 4 |
| D-15 | 套件管理工具：npm | 🟢 | Phase 1 |
| D-16 | TypeScript 鎖定 6.0.x（7.x 與 ESLint 工具鏈不相容） | 🟢 | Phase 1（已實測） |
| D-17 | 資料庫備份方式與存放位置（依 D-46 存放處須免費） | 🟡（使用者決定延後） | Phase 4 前（私人資料產生前） |
| D-18 | Supabase 採 Free；專案延到 Phase 3 才建立 | ✅ | — |
| D-19 | 照片 EXIF GPS 預設移除 | 🟢 | Phase 5 |
| D-20 | 登入方式與關閉公開註冊 | 🟡（方式）／🟢（關閉註冊） | Phase 4 |
| D-21 | PWA 工具（Serwist） | 🟢 | Phase 7 |
| D-22 | 主資料審核以腳本與報告進行，不做管理 UI | 🟢 | Phase 2 |
| D-23 | 新增文字專用深色衍生色 | ✅ | — |
| D-24 | 暗色模式：不做 | ✅ | — |
| D-25 | 系統劃分：採暫定劃分（依 TDX 代碼）；觀光鐵道先不收錄 | ✅ | — |
| D-26 | 貓空纜車不納入 | 🟢 | Phase 2 |
| D-27 | 貓咪路由沿用 `/life`、`/record` 慣例 | ✅ | — |
| D-28 | 貓咪不影響車站狀態（含深度探索）與鐵道完成率 | ✅ | — |
| D-29 | 未確認個體不取編號、不計入收藏數 | ✅ | — |
| D-30 | 合併採 snapshot 可復原、後進先出 | 🟢 | Phase 5 |
| D-31 | AI 貓咪辨識只預留介面 | ✅（不實作）／🟡（未來啟用方式） | 未來 |
| D-32 | `cat_station_associations` 只存手動常駐車站，不參與統計 | 🟢 | Phase 5 |
| D-33 | 收藏編號以每空間計數器取號、永不重用 | 🟢 | Phase 5 |
| D-34 | 介面中文改用裝置內建黑體，只保留 Noto Serif TC（方案 A） | ✅ | — |
| D-35 | Token 命名：品牌原色 `brand-*`，shadcn 語意變數對應品牌色 | 🟢 | Phase 1 |
| D-36 | 表單邊框衍生色 `#7F8680`（3:1） | 🟢 | Phase 1 |
| D-37 | 全域「＋ 紀錄」浮動按鈕延至 Phase 4 | 🟢 | Phase 4 |
| D-38 | 沿用 Next.js 16 範本預設的 Cache Components | 🟢 | Phase 4 |
| D-39 | shadcn/ui 元件尺寸放大（觸控 ≥ 44px）與圓角對齊規格 | 🟢 | Phase 1 |
| D-40 | Phase 2 開發與測試資料庫：容器內拋棄式 PostgreSQL 16 + PostGIS，CI 用 PostGIS 容器 | ✅ | — |
| D-41 | 資料來源頁讀取版控種子檔，不開放 `ops` 給 API；`data_sources` 新增 `license_url` | 🟢 | Phase 2 |
| D-42 | 匯入流程：預設 dry-run、轉乘合併審核檔與人工考證檔進版控、報告不進版控 | 🟢 | Phase 2 |
| D-43 | 腳本以 Node 原生 TypeScript 執行（`.mts`、`"type": "module"`），不加 tsx 等相依 | 🟢 | Phase 2 |
| D-44 | 匯入自動套用與待審的界線（座標 200 公尺門檻、站序變更、可信度） | 🟢 | Phase 2B 實測後確認 |
| D-45 | Migration 實作與 Phase 0 設計稿的差異（`line_stations` 主鍵等） | 🟢 | Phase 2 |
| D-46 | **零付費原則**：只用免費方案；需綁卡或可能扣款的服務一律先取得使用者明確同意 | ✅ | — |
| D-47 | Phase 2B 執行方式：~~TDX 金鑰用環境變數~~（D-48 改為不用 TDX）、只在容器內匯入、雲端環境不直連資料庫 | ✅ | — |
| D-48 | 不使用 TDX：臺鐵改用 data.gov.tw；收錄範圍由 `data/review/tra-scope.yaml` 決定 | ✅ | — |

---

## 詳細紀錄

### D-01 私人 Web App ✅
- **決定**：以 Web App 開發，Mobile First，Phase 7 加入 PWA；不開發原生 App。
- **理由**：使用者需求指定；兩人使用，維護一套程式碼成本最低。

### D-02 Next.js App Router + TypeScript 🟢
- **背景**：需要 SSR、Server Actions、與 Vercel 整合。2026-12-14 查詢：`next` latest 16.5.1，官方支援政策 16.x 為 Active LTS。
- **決定**：Next.js 16.x（Phase 1 當下穩定版），TypeScript strict。
- **替代方案**：Vite + React SPA + 獨立 API——需另外處理 SSR 與 API 部署，較複雜。
- **影響**：Next.js 16 的 middleware 命名與 API 變更須於 Phase 1 依官方文件確認。
- **Phase 1 實測（2026-12-14）**：安裝 `next@16.5.1`、`react@19.3.1`。Next.js 16 的 middleware 已改名為 **`proxy.ts`**（`node_modules/next/dist/docs/app/api-reference/file-conventions/proxy.md`），Phase 4 權限檢查依此命名。`LayoutProps` 等路由型別由 `next typegen` 產生，因此 `npm run typecheck` 為 `next typegen && tsc --noEmit`。

### D-03 Tailwind v4 + shadcn/ui + Lucide 🟢
- **理由**：shadcn/ui 官方文件表示所有元件已更新支援 Tailwind v4 與 React 19；元件原始碼放在 repo，可依手帳風格修改。`toast` 已棄用改用 `sonner`、`tailwindcss-animate` 改為 `tw-animate-css`（shadcn/ui 官方說明）。

### D-04 MapLibre GL JS 🟢
- **理由**：BSD-3-Clause 開源、無金鑰、支援向量圖磚與 PMTiles；鐵道誌、Inkstamp Map 等參考產品也採 OSM／MapLibre 生態（Inkstamp Map 頁面自述使用 PMTiles + MapLibre）。

### D-05 Supabase 🟢
- **理由**：一個服務提供 PostgreSQL + PostGIS、Auth、RLS、Storage；資料為標準 PostgreSQL，可用 `pg_dump` 遷出。
- **未確認**：Supabase 官方 PostGIS 文件未標示方案限制，Free 方案是否可用 PostGIS 需在建立專案時實測（`create extension postgis with schema extensions;`）。

### D-06 Vercel Hobby 🟢
- **理由**：Next.js 原生支援、預覽部署。
- **限制**：Vercel 服務條款規定 Hobby 方案僅限「personal or non-commercial use」。本專案為兩人私人非商業使用，**依字面解讀**符合，但這是我們的解讀，非 Vercel 明文確認。若未來有任何商業用途（例如與農莊業務結合），需改用 Pro（$20／月）或其他平台。

### D-07 照片儲存 🟡
- **選項**：
  | | Supabase Storage | Cloudflare R2 |
  |---|---|---|
  | 免費額度 | Free 1 GB；Pro 100 GB | 10 GB-month，egress 免費 |
  | 權限 | 與 Supabase RLS 同一套 | 伺服器簽發預簽網址，自行檢查成員資格 |
  | 圖片轉換 | Pro 以上才有 | 無（需自行產生縮圖） |
  | 複雜度 | 低 | 中（多一個服務與金鑰） |
- ~~推薦：若選 Supabase Pro → Supabase Storage；若維持 Supabase Free → R2。~~（2026-12-15 依 D-46 改寫）
- **2026-12-15 依 D-46**：不採 Supabase Pro。Phase 5 前在下列免費做法中決定（照片量依假設 A-06，原尺寸約 4 個月就會超過 Free 1 GB）：
  | 做法 | 費用 | 代價 |
  |---|---|---|
  | Supabase Storage + 上傳時壓縮（例如每張約 300 KB） | $0 | 非原圖畫質；1 GB 約可放 3,300 張，仍有上限 |
  | 原圖放使用者自己的 Google 相簿／雲端硬碟，網站只存縮圖與連結 | $0 | 照片分散兩處；外部連結可能失效 |
  | Cloudflare R2（10 GB 內免費） | $0 起 | 啟用時可能需要綁定付款方式（Phase 5 前查證官方條款）；超量自動扣款，依 D-46 需使用者明確同意 |
- **需使用者決定**：上表做法擇一（或組合）。

### D-08 三個 schema 🟢
- **決定**：`rail`（主資料）、`journal`（私人資料）、`ops`（匯入與審核，不暴露 API）。
- **理由**：滿足「主資料與私人資料分離」；權限邊界清楚。
- **影響**：Supabase API 設定需加入 `rail`、`journal` 至 exposed schemas。替代方案為全部放 `public` 加前綴，較簡單但邊界模糊。

### D-09 識別碼 🟢
- **決定**：uuid 主鍵；車站另有永不變更的 `code`（小寫英數與連字號），建立後不因來源代碼或名稱變動而改變。
- **理由**：TDX 規格未說明 StationID 跨版本是否穩定，不能作為長期主鍵。

### D-10 統計即時計算 🟢
- **理由**：兩人資料量小（造訪數千筆等級），即時 SQL 足夠；避免快取不一致。效能不足時再加可重算的 materialized view。

### D-11 主資料來源策略 🟢
- **決定**：TDX（臺鐵、高鐵、各捷運與輕軌、阿里山林鐵）為現行路網主要來源；政府資料開放平台資料集作為交叉比對；OSM 補線型與歷史車站線索；糖鐵、觀光鐵道、歷史車站以人工考證（附來源）補充。詳見 [DATA_SOURCES.md](./DATA_SOURCES.md)。
- **前提**：TDX 需註冊會員取得 API 金鑰（訪客每 IP 每日 20 次，只能瀏覽器存取）。
- **2026-12-15 使用者決定改為不用 TDX（D-48）**：申請流程複雜，且是否有免費方案未確認（D-46）。改以不需金鑰的開放資料為主：臺鐵、阿里山林鐵用 data.gov.tw；高鐵、捷運、輕軌預計用 OSM（可信度 B，尚未實作）；其餘不變。TDX 匯入程式保留不刪，日後可再啟用。

### D-12 列舉值實作 🟢
- **決定**：`text` 欄位 + `CHECK` 約束。
- **理由**：PostgreSQL enum 新增值容易、刪除或改名困難；CHECK 可在 migration 中直接修改。

### D-13 底圖圖磚 🟡
- **選項**：自託管 PMTiles／OpenFreeMap／MapTiler 免費層（見 [ARCHITECTURE.md §6](./ARCHITECTURE.md#6-地圖與圖磚方案)）。
- **已查證**：OpenFreeMap 條款（2026-11-24 版）允許免費、無請求上限、可商用、免金鑰，但無 SLA；Protomaps PMTiles 可自行切出台灣範圍自託管；MapTiler Free 需金鑰且限非商業。
- **推薦**：開發期用 OpenFreeMap，正式期評估自託管 PMTiles。需實測繁體中文字型（glyphs）顯示。

### D-14 環狀線起訖同站 🟡
- **問題**：例如沿環狀線繞一圈回到原站，或臺鐵環島。
- **暫定**：Phase 4 前不允許上下車站相同（CHECK）；若需要，改為「路徑由使用者選定的路段序列」，移除 CHECK。

### D-15 npm 🟢
- **理由**：雲端環境已內建 npm，無需額外安裝。

### D-16 TypeScript 版本 🟢（Phase 1 已實測）
- **背景**：npm `typescript` latest 為 7.0.2（2026-07 發布的新世代版本），6.x 仍可用。
- **實測結果（2026-12-14）**：以 7.0.2 執行 `eslint` 時，`eslint-config-next` 內的 typescript-eslint 直接崩潰；typescript-eslint 的 peer 範圍為 `typescript >=4.8.4 <6.1.0`。7.x 也不提供舊式 JavaScript 編譯器 API。
- **決定**：`package.json` 鎖定 `typescript ~6.0.0`（安裝 6.0.3）。lint、typecheck、build 均通過。
- **何時重新評估**：typescript-eslint 正式支援 7.x 後，再升級並重跑 Phase 1 驗收。

### D-17 備份 🟡（2026-12-14 使用者決定延到 Phase 4）
- **2026-12-14 使用者決定**：Phase 2 先不處理備份。理由：Phase 2 只有鐵道主資料，可由來源與版控的審核檔重新匯入；私人資料從 Phase 4 才開始產生，備份方式需在 Phase 4 前決定。
- **背景**：Supabase Free 無自動備份；Pro 有每日備份（保留 7 天），PITR 為額外付費。
- **推薦**：無論方案，皆每週以排程作業執行 `pg_dump`，加密後存到使用者自己的私人雲端儲存（例如 R2 私有 bucket 或使用者 Google Drive），**不得存在 Git repo**。
- **需使用者決定**：備份存放位置、是否接受 GitHub Actions 存放資料庫連線字串作為 Secret。
- **2026-12-15 依 D-46**：存放處限免費方案（例如使用者自己的 Google 雲端硬碟），不使用付費備份服務或 Supabase PITR。

### D-18 Supabase 方案與開發專案 🟡
- **問題**：Free 方案閒置 1 週會暫停、最多 2 個 active 專案、無備份。
- **推薦**：開發期用 Free（1 個測試專案 + 1 個正式專案剛好 2 個）；正式長期使用時視照片與備份需求評估 Pro。
- **需使用者動作**：Phase 2 前由使用者本人建立 Supabase 專案（Claude 不得代為建立付費服務），或確認雲端容器可執行本機 Supabase（Docker）。
- **2026-12-14 使用者決定**：Phase 2A 使用容器內 PostgreSQL（D-40），不建立任何雲端服務；Supabase 專案之後由使用者建立（Phase 2B 套用 migration 前）。
- **2026-12-15 使用者決定（定案）**：採 **Free**（符合 D-46）。因雲端開發環境無法直連資料庫（D-47），**Phase 2B 不建立 Supabase 專案**；延到 Phase 3 網站需要讀取鐵道資料時，由使用者本人建立，屆時再決定 migration 與資料的套用方式。

### D-19 EXIF 🟢
- **決定**：上傳時預設移除 EXIF 位置與裝置資訊，保留拍攝時間於資料庫欄位；使用者可逐張選擇保留位置（存於受 RLS 保護的欄位）。

### D-20 登入方式 🟡／關閉註冊 🟢
- **關閉公開註冊**：已決定（私人網站必要）。
- **登入方式待確認**：推薦 Email Magic Link／OTP（無密碼、無須第三方帳號）；可選加 Google 登入。

### D-21 PWA 🟢
- **暫定**：Serwist（@serwist/next 9.6.0）。Phase 7 前確認與 Next.js 16 相容，若不相容改用 Next.js 內建 manifest + 手寫 Service Worker。

### D-22 主資料審核方式 🟢
- **決定**：Phase 2 以 CLI 腳本輸出差異報告（Markdown）供人工審核，核准後套用；不開發網站內管理介面。

### D-23 衍生文字色 ✅（2026-12-14 使用者同意）
- **背景**：Phase 0 計算對比度，Muted 在 Canvas 上 4.27:1、Accent 在 Surface 上 3.89:1、Rail 在 Surface 上 4.43:1，小字未達 WCAG AA 4.5:1。
- **決定**：新增文字專用深色變體（見 [DESIGN_SYSTEM.md §2.4](./DESIGN_SYSTEM.md#24-衍生文字色d-23-已確認)），品牌原色不變。Phase 1 已實作於 `src/app/globals.css`，對比度由 `tests/unit/design-tokens.test.ts` 自動檢查。

### D-24 暗色模式 ✅（2026-12-14 使用者決定：不做）
- **決定**：不做暗色模式。`globals.css` 不含 `.dark` 區塊；`dark:` 變體改為只在 `.dark` 類別下生效，而本專案永不加上該類別，避免 shadcn 元件內建的 `dark:` 樣式依作業系統深色偏好誤套用。已移除 `next-themes`，Toast 固定淺色。
- **日後若要做**：語意變數集中在 `globals.css` 一處，新增一組值即可；需重新計算對比度。

### D-25 系統劃分 ✅（2026-12-14 使用者採用暫定劃分）
- **問題**：完成率以「系統」為單位。需決定：新北捷運的環狀線、淡海輕軌、安坑輕軌是一個系統還是三個；觀光鐵道（例如舊線觀光列車、臺鐵觀光支線）是否獨立於臺鐵；糖鐵各觀光路線是否合為一個系統。
- **暫定**：依 TDX 的 RailSystem 代碼劃分（TRTC、NTMC、NTDLRT、NTALRT、TYMC、TMRT、KRTC、KLRT 各為一個系統）；臺鐵支線屬臺鐵；糖鐵合為一個系統；觀光鐵道中非臺鐵營運者各為一個系統。見 [DATA_SOURCES.md](./DATA_SOURCES.md#2-鐵道系統劃分d-25-暫定)。
- **2026-12-14 使用者決定**：採用上述暫定劃分；**觀光鐵道（B-6）先不收錄**，待使用者確認清單後再新增系統。Phase 2A 已寫入系統種子 `supabase/seed/system/railway-systems.json`（12 個系統：11 個 TDX 系統＋糖業鐵道；只有業者與系統設定，沒有車站）。
- **影響**：系統代碼一旦有私人紀錄引用就不宜再改；若日後要合併新北捷運三個系統，需走「擴充 → 遷移 → 收縮」（DATABASE §10）。

### D-26 貓空纜車 🟢
- **背景**：TDX Metro API 的 RailSystem 列舉含 `TRTCMG`（臺北捷運貓空纜車）。
- **決定**：纜車不是鐵道，不納入收錄範圍。

### D-27 貓咪路由慣例 ✅
- **背景**：追加需求原文指定 `/library/cats`、`/library/cats/[catId]`、`/library/cats/encounters`、`/records/new/cat`，與既有生活圖鑑 `/life/*`、快速紀錄 `/record/*` 不一致。
- **決定**（使用者 2026-12-14 確認）：採 `/life/cats`、`/life/cats/[catId]`、`/life/cats/encounters`、`/record/cat`。

### D-28 貓咪不影響車站狀態 ✅
- **決定**（使用者 2026-12-14 確認）：貓咪相遇即使關聯車站造訪，也不使車站成為深度探索；不影響任何完成率、里程、護照；不自動建立造訪（BR-108）。

### D-29 未確認個體 ✅
- **決定**（使用者 2026-12-14 確認）：「尚未確認」建立 `unconfirmed` 暫存個體，不取收藏編號、不計入不重複收藏數，相遇計入累計相遇次數；確認身分後才取號（BR-103）。
- **理由**：避免日後合併造成編號跳號與收藏數膨脹。

### D-30 合併與復原 🟢
- **決定**：合併寫入 `journal.cat_merges.snapshot`（jsonb），復原依 snapshot 還原；同一鏈上依後進先出順序復原；被合併個體保留原編號不重用。
- **替代方案**：軟合併（只加 alias，不移動相遇）——查詢處處要展開別名，統計容易重複，不採用。

### D-31 AI 貓咪辨識 ✅（不實作）
- **決定**：Phase 0–7 不實作、不申請 AI API；只在 `domain/cat-match.ts` 定義 `CatMatchSuggester` 介面，Phase 5 提供規則式實作（毛色＋車站）。
- **未來啟用前需決定**：服務供應商、照片是否離開自己的儲存空間、費用、兩人同意。結果只作建議，不得自動合併。

### D-32 常駐車站 🟢
- **決定**：`cat_station_associations` 只存使用者手動標記的常駐／常出沒車站；「曾在哪些車站遇見」由相遇推導；統計只用相遇（BR-106）。
- **理由**：同一事實只有一個來源，避免重複累計。

### D-33 收藏編號取號 🟢
- **決定**：`journal.workspace_counters` 每空間計數器，以單一 `UPDATE … RETURNING` 取號；刪除與合併不回收（BR-102）。
- **替代方案**：`max(collection_no)+1`——併發時可能重號，且刪除最大號後會重用，不採用。

### D-34 中文網頁字型 ✅（2026-12-14 使用者採用方案 A）
- **背景**：DESIGN_SYSTEM §3 假設首屏字型 ≤ 300KB，要求 Phase 1 實測。
- **實測（2026-12-14，正式建置，Chromium，Phase 1 空白頁面殼）**：

  | 頁面 | 字型檔數 | 字型傳輸量 |
  |---|---|---|
  | 手機 `/map`（探索模式，只用 Noto Sans TC + Inter） | 8 | 約 490KB |
  | 手機 `/trips`（回憶模式，加上 Noto Serif TC 標題） | 13 | 約 863KB |
  | 桌面 `/map` | 11 | 約 711KB |

  另外 CSS 傳輸量約 197KB（gzip 後），大部分是 `next/font` 為中文字型產生的數百條 `@font-face` 分割規則。
- **原因**：`next/font` 依 Unicode 範圍把中文字型切成約 100 片／字重，頁面用到哪些字就下載哪些片；中文字分散在許多片中，且 3 個字重各自下載。頁面文字越多，下載量越大，正式內容上線後只會更高。
- **選項**：

  | 選項 | 做法 | 優點 | 缺點 |
  |---|---|---|---|
  | A（推薦） | 介面中文改用系統字型（蘋果 PingFang TC、Windows 微軟正黑體、Android Noto Sans CJK），**只保留 Noto Serif TC** 給回憶模式標題，Inter 保留 | 探索模式幾乎零中文字型下載；手機地圖頁最在意速度 | 各平台中文字形略有差異（皆為成熟黑體） |
  | B | 保留 Noto Sans TC，字重由 3 個減為 2 個（400／700） | 視覺一致 | 約減少三分之一，仍高於 300KB |
  | C | 維持現狀 | 不需改動 | 行動網路首次載入較慢；Phase 7 PWA 快取後改善 |
- **決定（2026-12-14 使用者）**：採用方案 A。介面中文改用裝置內建黑體，字族順序 `Inter → PingFang TC → Heiti TC → Microsoft JhengHei → Noto Sans CJK TC → Noto Sans TC → Source Han Sans TC → system-ui`（都是本機字型，不下載）；Noto Serif TC 只用於回憶模式標題與品牌字標；Inter 不變。
- **實作後實測（正式建置，Chromium）**：

  | 頁面 | 方案 A 前 | 方案 A 後 |
  |---|---|---|
  | 手機 `/map` | 約 490KB | 約 47KB（只有 Inter） |
  | 手機 `/trips`（明體標題） | 約 863KB | 約 273KB |
  | 桌面 `/map`（側欄品牌字標為明體） | 約 711KB | 約 268KB |
  | CSS（gzip 後） | 約 197KB | 約 86KB |

  由 `tests/e2e/fonts.spec.ts` 持續檢查三頁皆 ≤ 300KB、且不宣告 Noto Sans TC。
- **注意**：明體同樣依 Unicode 範圍分片下載，每片約 70KB。回憶模式頁目前已接近 300KB，**明體只用於標題**，內文、說明一律用黑體；Phase 5 日誌頁若標題字數增加導致超標，再評估改為只在大標使用或縮減字重。各平台中文字形會略有差異（蘋方、微軟正黑體等），屬預期。

### D-35 Token 命名與 shadcn 語意對應 🟢
- **問題**：shadcn/ui 的語意變數 `--accent` 指「懸停底色」，與品牌「Accent 復古磚紅」同名但意義不同；`--primary`、`--muted` 也是語意名稱。
- **決定**：品牌原色以 `--brand-*` 命名（Tailwind 類別為 `bg-forest`、`text-brick-strong` 等），shadcn 語意變數（`--primary`、`--accent`…）再指向品牌色。對照表見 [DESIGN_SYSTEM.md §2.6](./DESIGN_SYSTEM.md#26-phase-1-實作對照)。
- **影響**：元件需要「品牌磚紅」時用 `brick`／`brick-strong`，不可用 shadcn 的 `accent`。

### D-36 表單邊框衍生色 🟢
- **背景**：品牌 Border `#DED8CB` 在暖白上只有約 1.3:1，作為輸入框邊框不符合 WCAG 1.4.11（介面元件需 3:1）。
- **決定**：新增 `--brand-control-line: #7F8680`（岩石灰綠系），只用於輸入框、核取方塊等表單元件邊框；在暖白上 3.65:1、米白上 3.29:1。卡片與分隔線仍用品牌 Border。由 `tests/unit/design-tokens.test.ts` 自動檢查。
- **可逆**：若覺得太深，可在 3:1 以上範圍內調淺。

### D-37 全域「＋ 紀錄」浮動按鈕延後 🟢
- **背景**：UI_SPEC §0.1 的 FAB 選單項目（登記造訪、新增乘車、生活紀錄、貓咪相遇）在 Phase 1 都還沒有對應頁面。
- **決定**：Phase 1 不放 FAB，避免出現點了沒反應的按鈕；Phase 4 第一個紀錄功能（登記造訪）上線時加入，其餘項目隨各 Phase 加入。

### D-38 Cache Components 🟢
- **背景**：Next.js 16.5 的 `create-next-app` 範本預設開啟 `cacheComponents` 與 `partialPrefetching`。Phase 1 頁面皆為靜態，建置與測試均正常。
- **決定**：先保留範本預設。Phase 4 加入登入與私人資料時，依官方文件確認私人頁面不會被快取到其他使用者；若有疑慮改為關閉並記錄。

### D-39 shadcn/ui 元件調整 🟢
- **背景**：shadcn/ui「nova」預設的按鈕、輸入框高度為 32px，低於手機 44px 點擊區域要求；圓角也與 DESIGN_SYSTEM §4 不同。
- **決定**：直接修改 repo 內的元件原始碼——按鈕預設 44px（`sm` 36px 只用於桌面密集區）、圖示按鈕 44px、輸入框與下拉選單 44px、核取方塊與圓鈕 20px（須搭配 ≥ 44px 高的標籤列）、開關 44×24px；圓角改為輸入框 6px、按鈕與卡片 10px、對話框 16px；焦點環改為不透明鐵道霧藍。
- **影響**：日後用 `shadcn add` 新增元件時，需比照調整並跑 E2E 尺寸測試。

### D-40 Phase 2 開發與測試資料庫 ✅（2026-12-14 使用者選擇）
- **決定**：Phase 2A 在雲端容器內以 apt 安裝 PostgreSQL 16 + PostGIS 3.4，用 `scripts/db/local-pg.sh` 啟動拋棄式叢集（只綁定 127.0.0.1）；CI 使用 `postgis/postgis:16-3.4` service container。不啟動 Docker、不用 Supabase CLI 本機堆疊、不建立任何雲端服務。
- **Supabase 相容**：`scripts/db/bootstrap-local.sql` 建立 Supabase 內建的 `anon`、`authenticated`、`service_role`（BYPASSRLS）角色與 `extensions` schema，讓權限測試貼近 Supabase。此檔**只用於本機與 CI**，不是 migration。
- **安全措施**：`db:reset` 只允許 localhost 連線字串，避免誤刪雲端資料庫。
- **實測**：容器內 Ubuntu 套件 PostGIS 3.4.2 需要 PostgreSQL 16.16，原本的 16.15 載入失敗（`undefined symbol: heap_datum_check`），已升級容器內 PostgreSQL（只影響拋棄式容器）。
- **限制**：容器內環境與 Supabase 仍有差異（例如 `auth` schema、PostgREST、Exposed schemas 設定），Phase 2B 套用到 Supabase 測試專案時需再驗證一次。

### D-41 資料來源頁的資料來源 🟢（Phase 2A，偏離原計畫）
- **原計畫**：資料層讀 `ops.data_sources` 公開欄位；未連線時顯示「尚未連線資料庫」。
- **改為**：頁面讀取版控的系統種子檔 `supabase/seed/system/data-sources.json`（同一份檔案由 `npm run db:seed` 寫入 `ops.data_sources`），經 Zod 驗證後顯示。
- **理由**：(1) SECURITY 規定 `ops` 不經 API 暴露；(2) Phase 2 尚無 Supabase 專案，網站若直接連 PostgreSQL 需在部署環境放資料庫密碼，與 Supabase + RLS 架構不符；(3) 授權與顯名文字是版控設定，種子檔就是唯一真實來源，頁面內容不會與資料庫不一致。
- **另外**：`ops.data_sources` 新增 `license_url`（政府資料開放授權條款要求顯名時附授權連結）與 `sort_order`。
- **何時重新評估**：若日後需在網站顯示匯入批次或最後更新時間，改以 `rail` schema 的 security definer view 或伺服器端 service role 讀取。

### D-42 匯入流程 🟢
- **預設 dry-run**：`npm run import -- <tdx|manual> …` 在交易中執行完整匯入後回復，只輸出差異報告；加 `--apply` 才寫入。報告與正式寫入使用同一套程式，預覽內容即寫入內容。
- **轉乘合併（BR-22）**：同系統同名（忽略空白與結尾「站」字）的外部車站列為候選；使用者在 `data/review/<system>.yaml` 寫 `merge` 或 `keepSeparate` 後才能 `--apply`。已分別建立的車站不會在匯入時合併，只產生 `merge` 待審修訂。
- **版控**：`data/review/`（只有官方外部代碼）與 `data/manual/`（人工考證，附來源說明）進版控；`data/raw/`（API 原始回應）與 `data/reports/`（可重新產生）不進版控。
- **代碼產生**：車站 `code` = `{系統代碼}-{主要外部代碼轉小寫}`，衝突時加 `-2`；一經建立，資料庫 trigger 禁止修改。

### D-43 腳本執行方式 🟢
- **決定**：`scripts/` 以 Node 22 原生 TypeScript（type stripping）執行，副檔名 `.mts`；`package.json` 加 `"type": "module"`；`tsconfig.json` 加 `allowImportingTsExtensions`（搭配既有 `noEmit`）與 `erasableSyntaxOnly`（禁止 Node 無法直接執行的語法，例如參數屬性、enum）。
- **理由**：不增加 tsx、ts-node 等相依；typecheck 仍涵蓋腳本。
- **實測**：`npm run build`、lint、typecheck、Vitest、Playwright 在 `"type": "module"` 下皆通過。

### D-44 匯入自動套用與待審的界線 🟢（Phase 2B 以真實資料確認）
| 變更 | 處理 |
|---|---|
| 新增車站、路線、路段、站序 | 自動套用（修訂 `auto_applied`），因為 `--apply` 前已人工看過 dry-run 報告 |
| 英文名、地址、站間距離 | 自動套用 |
| 中文站名改變 | 套用新名、舊名寫入 `station_aliases`（former_name）、修訂**待審** |
| 座標移動 ≤ 200 公尺 | 自動套用（視為座標修正） |
| 座標移動 > 200 公尺，或來源不再提供座標 | **不套用**，產生 `relocate` 待審（可能是遷站，需新增站址） |
| 站序改變 | 套用新站序，舊站序保存在修訂 `before`，修訂**待審** |
| 來源中消失 | 不刪除，標記 `missing_since`，`status_change` **待審** |
| 低可信度來源要改高可信度資料 | **不套用**，修訂待審 |
| 座標超出臺灣範圍（含 0,0） | 以「位置不明」建立並列入報告問題 |
- **待確認**：200 公尺門檻與站序變更自動套用，需在 Phase 2B 看過真實資料差異後確認。

### D-45 Migration 與 Phase 0 設計稿的差異 🟢
| 項目 | 設計稿 | 實作 | 理由 |
|---|---|---|---|
| `line_stations` 主鍵 | `(line_id, variant, seq, valid_from)` | uuid 主鍵 + `UNIQUE NULLS NOT DISTINCT (line_id, variant, seq, valid_from)` | `valid_from` 可為 NULL（起始日不明），不能放進主鍵（需 PostgreSQL 15+，Supabase 符合） |
| 日期精度欄位 | `date + precision` | `*_precision` 只允許 `day`／`month`／`year`，且與日期同時為 NULL | 「完全不知道」以兩欄皆 NULL 表示，避免兩種寫法 |
| `segments` | `length_m`、`length_source` | 加 CHECK：`length_m` 為 NULL ⇔ `length_source = 'none'` | BR-13 一致性 |
| `stations.code` | 永不變更 | 加 trigger 拒絕修改 | 由資料庫保證，不只靠程式 |
| `ops` RLS | 不暴露 | 另外啟用 RLS 且不建立 policy | 萬一誤加入 API 也讀不到 |
| `systems.operator_id` | FK RESTRICT | 可為 NULL | 已全線廢止的歷史鐵道可能沒有現存業者 |
| `ops.data_sources` | — | 新增 `license_url`、`sort_order` | D-41 |
| `ops.data_revisions` | `reviewed_by` | 暫不加外鍵 | `journal.profiles` 在 Phase 4 建立，屆時補外鍵 |

### D-46 零付費原則 ✅（2026-12-15 使用者決定）
- **決定**：本專案盡量不使用任何付費平台或架構。
  1. 預設只使用**免費方案**；有免費替代做法時，優先採用免費做法，即使操作較不方便。
  2. 任何需要**綁定信用卡或付款方式**、或**可能自動扣款**的服務（例如超量計費），都視同付費服務，必須先取得使用者明確同意才可建立或啟用。
  3. 免費方案的額度上限與限制（例如 Supabase Free 閒置暫停、無自動備份、1 GB 儲存）要在設計時正面處理，不以「升級付費」作為預設解法。
  4. 評估新服務時，一律列出：是否免費、是否需綁卡、超量後的行為（暫停或扣款）、官方條款查證日期。
- **影響**：D-07 照片儲存與 D-17 備份只在免費選項中決定；D-18 採 Free；ARCHITECTURE §7「組合 B（Supabase Pro）」不再是候選，只在使用者主動要求時才評估。
- **現況（2026-12-15）**：專案沒有產生任何費用；使用中的服務只有 GitHub（公開 repo）、GitHub Actions（公開 repo 免費）、Claude Code 雲端環境（使用者既有的 Claude 訂閱，不屬本專案新增支出）。
- **已知風險**：Vercel Hobby 僅限個人、非商業用途；若日後用於農莊行銷等商業用途，需重新評估部署平台。

### D-47 Phase 2B 執行方式 ✅（2026-12-15 使用者決定）
- **背景**：Claude Code 雲端環境的對外連線只能經由 HTTPS 代理（443 埠）；代理文件明列「直接以 TCP 連線資料庫」不支援。2026-12-15 實測 Supabase 連線池的 5432、6543 埠皆無法連線；`api.supabase.com` 與 TDX API 的 HTTPS 可連線（無金鑰時回 401）。
- **決定**：
  1. **TDX 金鑰**：由使用者在雲端環境設定新增環境變數 `TDX_CLIENT_ID`、`TDX_CLIENT_SECRET`（只有使用者的個人環境看得到；新工作階段啟動時生效）。不使用網路秘密表單，因為 TDX 取得通行證與查資料在同一個網址，代理自動附加的認證標頭可能與查資料的通行證衝突。金鑰不可貼在對話、不可進 Git。
  2. **只在容器內匯入**：2B 在容器內的拋棄式資料庫匯入並產生差異報告；匯入結果可由 TDX 與版控內的審核檔（`data/review/`）完整重建。
  3. **不送進 Supabase**：Supabase 專案與套用方式延到 Phase 3（D-18）。屆時可選：使用者在 SQL Editor 貼上產生的 SQL，或使用 Supabase 管理 API 權杖（HTTPS），需使用者再決定。
  4. **環境設定腳本**：雲端環境已存設定腳本，新工作階段建立容器時自動安裝 PostgreSQL 16、PostGIS 與專案套件（2026-12-15 在現有容器手動執行成功；首次自動執行待新工作階段驗證）。
- **已確認**：Node 內建 `fetch` 在雲端容器可直接連到 TDX（不需額外代理設定）。
- **2026-12-15 更新**：使用者決定不用 TDX（D-48），第 1 點不再需要；其餘維持。

### D-48 不使用 TDX；臺鐵改用 data.gov.tw ✅（2026-12-15 使用者決定）
- **背景**：TDX 申請流程複雜（註冊、等審核、設定環境變數），且是否有免費方案未確認（D-46）。
- **決定**：
  1. 不申請 TDX 金鑰。臺鐵改用 data.gov.tw 的「臺鐵車站基本資料集」（33425）與「臺鐵鐵路里程」（6999），國營臺灣鐵路公司提供，政府資料開放授權條款第 1 版，可信度 A。轉接器：`scripts/import/datagov/tra.mts`。
  2. 里程資料集沒有路線代碼與站序：**站序依累積里程排序**、**站間距離為累積里程差**（`length_source = official`）。
  3. **收錄範圍由版控的 `data/review/tra-scope.yaml` 決定**：只收 12 條客運路線；貨運、港口、基地側線不收；舊山線、舊臺東線依 B-6 先不收；「臺北-環島」（1001，與臺北站座標、里程相同）判斷為票務代碼不建立車站。里程資料出現範圍檔沒有的路線時，匯入會停下等人工決定。
  4. 里程資料中查不到車站資料的站碼（2026-12-15 下載：收錄路線內 32 個，全部路線 52 個）**不建立車站、不猜站名**；站間距離仍依累積里程計算，所以不受影響。
  5. 路線英文名不自創（來源沒有）；路線代碼（例如 `western-trunk`）為本專案自訂識別碼，寫入後不改。
  6. 阿里山林鐵：資料在農業部平台（data.moa.gov.tw），2026-12-15 雲端環境連線在 TLS 交握時被切斷（B-7），**暫緩**。
  7. 高鐵、捷運、輕軌：預計用 OSM，需先解決 Geofabrik 下載被中斷的問題（B-8），另行規劃。
- **已知限制**：兩個資料集最後更新為 2024-05-13，之後新開或改名的車站不在資料中；報告會標示資料日期。來源英文站名有「Zhongli_Taoyuan」「Zhongli_Yilan」（中壢、中里）等寫法，照來源保留。
- **待使用者確認**：「南方小站」（5998，只出現在潮州基地側線）是否為可一般造訪的車站；目前隨側線不收錄。

### D-49 阿里山林鐵匯入方式；原始檔例外放入版控 ✅（2026-12-15 使用者決定「照建議做法匯入林鐵」）
- **背景**：林鐵資料在農業部平台（data.moa.gov.tw），雲端環境連首頁都在 TLS 交握時被切斷（B-7），重試無效。使用者改用瀏覽器下載 data.gov.tw 的兩個資料集，貼到對話中提供。
- **資料**：
  - 「林鐵處_林鐵車站基本資料」（136446）：22 站，都有座標，資料內更新時間 2024-05-10。
  - 「林鐵處_路線車站基本資料」（139579）：4 個 LineID 與站序，**沒有路線名稱、里程欄全空**，資料內更新時間 2021-05-05。
- **決定**：
  1. **原始檔放入版控**：`data/sources/datagov-afr/`（含 manifest 與 sha256、README）。這是 D-42「原始檔不進 Git」的例外：雲端環境無法重新下載，不保存就無法重建；政府開放資料可轉載，須標示出處。可信度維持 A（官方資料），但來源說明註明「使用者自 data.gov.tw 下載後提供」，無法與官方檔案雜湊比對。
  2. **車站收錄 20 站**，包含目前不在任何收錄路線上的站（本線各站、屏遮那、二萬平、對高岳、祝山），它們都有官方座標。
  3. **第一分道、第二分道（374、375）不收錄**：兩者座標完全相同、沒有地址與網址、英文名為「Switch」，判斷為分道點而非旅客車站。**待使用者確認**。
  4. **路線只建神木線（LineID 3）與沼平線（LineID 4）**：名稱與站序依官網支線頁（https://afrch.forest.gov.tw/0000300 ，2024-07-06 起適用）的時刻表核對。路線名稱與佐證寫在版控的 `data/review/afr-scope.yaml`。
  5. **本線（疑 LineID 1）、祝山線（疑 LineID 2）暫不建立**：2021 年的站序不完整（本線只到十字路；祝山車站 2023-11-21 才重新啟用），建了會讓路線完成率算錯。後續用 Playwright 讀官網本線頁的時刻表補齊，給使用者審核後再建立。
  6. **沒有里程**：路段長度為空（`length_source = none`），不自行估算。
  7. 轉接器 `scripts/import/datagov/afr.mts`；指令 `npm run import -- datagov afr [--apply]`。出現範圍檔沒有的 LineID、收錄路線經過已排除的站、站序重複時一律停下。
- **已知限制**：林鐵嘉義站與臺鐵嘉義站是不同系統的車站，各自獨立計數（BR-20），之後可在地圖上群組顯示。
- **補充（2026-12-15 使用者指示「補林鐵本線站序」）**：
  1. 本線改依林鐵官網兩頁整理：「林鐵本線」時刻表（/0000115，2025-01-10 起適用）提供停靠順序；「票價資訊」（/0000119）的 16 站票價矩陣提供全部車站順序（票價自阿里山起沿線遞增），補上時刻表沒有停靠的木屐寮、屏遮那。兩頁順序一致。
  2. 站序寫在 `data/review/afr-scope.yaml` 的 `curatedLines`（路線 `main`、名稱依頁面標題「林鐵本線」），每站以開放資料的 StationID 表示；匯入時交叉檢查開放資料 LineID 1 的 13 站必須依相同順序包含在內，否則停下。
  3. 修訂紀錄的來源仍記為 `data-gov-tw`（車站身分來自開放資料），站序的官方佐證寫在範圍檔 `evidence`，資料來源頁的官網條目也已註明。
  4. 官網沒有現行里程表（原營業里程頁 /0000120 已不存在），路段不填里程。
  5. 官網票價矩陣不含第一分道、第二分道，支持「不是旅客車站」的判斷（仍待使用者確認）。
  6. **站名以開放資料為準**（2026-12-15 使用者確認）：鹿滿（362，官網寫「鹿麻產」）、木屐寮（364，官網票價表寫「木履寮」）。
  7. **祝山線**（2026-12-15 使用者指示「想辦法建立祝山線」）：官網支線頁沒有中途站，改依官網車站頁整理——阿里山站頁寫明是祝山線起點，對高岳站頁寫明「祝山線鐵路沿途經過對高岳」；開放資料 LineID 2（阿里山→沼平→對高岳）依序包含在內，再接上 2023 年 11 月重新啟用的祝山站。站序：阿里山→沼平→對高岳→祝山（`curatedLines` 的 `zhushan`）。
  8. **祝山線里程**：取各車站頁的「距阿里山車站」公里數（沼平 1.3、對高岳 4.9、祝山 6.25），`curatedLines` 新增選填欄位 `km`（必須與站序一一對應且遞增）。官網沒有說明是否為鐵道里程；對高岳直線距離約 1.8 公里、頁面寫 4.9 公里，判斷為沿線距離。阿里山—沼平路段與沼平線共用，因此該路段長度也由空白更新為 1.3 公里。
  9. **本線里程**（2026-12-15 使用者指示「補林鐵本線里程」）：取官網各車站頁的「里程」欄（嘉義 0 → 阿里山 71.6 km，16 站沿站序遞增），站間距離為里程相減（與臺鐵相同做法）；終點 71.6 km 與舊營業里程表「阿里山至嘉義 71.60 km」一致。既有站序加上里程屬「站序內容改變」，依 D-42 套用並留下 1 筆待審修訂。
  10. **神木線不補里程**：神木車站頁的「里程」69.94 km 是本線系統的里程，無法確認等於神木線（阿里山→神木）的行駛距離，不以相減推算。

### D-50 高鐵、捷運、輕軌改用 OpenStreetMap（經可用鏡像）＋官方核對 ✅（2026-12-15 使用者決定）
- **背景**：不用 TDX（D-48）後，高鐵與捷運沒有像臺鐵那樣完整的官方開放資料（多數缺站序；桃園、台中查不到車站座標資料集；鐵道局高鐵 CSV 與國土測繪中心圖層在雲端環境被防機器人機制或 403 擋下，未嘗試繞過）。Geofabrik 與 overpass-api.de 連線被重置（B-8），但 **maps.mail.ru 的 Overpass 鏡像可用**（2026-12-15 實測，資料時間為當天）。
- **使用者決定**：
  1. **OSM 為主＋官方交叉核對**：座標與英文名取自 OSM（可信度 B）；**車站代碼、站名、站序依業者官方資料**，寫在 `data/review/<系統>-scope.yaml` 並附佐證。OSM 站名必須與官方站名相同，不同時匯入停下（範圍檔可用 `osmName` 註明）；OSM 查詢抓到範圍檔沒有的元素時列入報告，不自動收錄。
  2. **高鐵先試做，再逐系統**：台北捷運 → 新北捷運與輕軌 → 桃園 → 台中 → 高雄，每個系統都先試跑、使用者同意才寫入。
  3. **擷取檔放進版控**（`data/sources/osm-<系統>/`，依 ODbL 標示出處與授權）：只存精簡後的車站元素與 manifest（鏡像、OSM 資料時間、查詢、sha256）。這是 D-42 的另一個例外，理由同 D-49：鏡像可能失效。
  4. **路段里程先空白**：之後處理線型時以軌道線型估算並標示「估算」（`length_source = geometry`）。
- **實作**：`scripts/import/osm/osm.mts`（共用）；指令 `npm run import -- osm-fetch <系統>`、`npm run import -- osm <系統> [--apply]`。公用鏡像常回 504，擷取時最多重試 3 次。
- **高鐵**：官網訂票區車站選單依序列出 12 站（南港 → 左營），代碼取選單 value 轉小寫（例如 `nangang`、`xinzhu`；**寫入後不改**）；路線暫名「台灣高鐵」（官網沒有另外的路線名稱）。座標以臺鐵共站或相鄰車站核對，8 組距離 23～350 公尺。
- **台北捷運（2026-12-15）**：
  - **範圍**：依 D-25，台北捷運（`trtc`）收文湖、淡水信義、新北投支線、松山新店、小碧潭支線、中和新蘆、板南；環狀線（Y）屬新北捷運（`ntmc`），之後另做。與環狀線共站的大坪林、景安、頭前庄、板橋、新埔在兩系統各為獨立車站（BR-20）。
  - **官方依據**：官網（www.metro.taipei）首頁票價查詢的車站選單，每個選項是「官方代碼 站名」（BR、R、G、O、BL 共 122 個代碼、109 個不重複站名）。站序依代碼數字；支線分歧站（北投、七張、大橋頭）另以 OSM 路線 relation 核對。
  - **車站代碼**：取該站在選單中**第一次出現的官方代碼**轉小寫（例如台北車站 R10/BL12 → `r10`）；同一系統多線共用的轉乘站只建一筆（BR-22），其他代碼寫在範圍檔註解。**寫入後不改。**
  - **中和新蘆線分岔**：依 BR-14 以 `variant` 表示：`main` 南勢角 → 迴龍（21 站）、`luzhou` 南勢角 → 大橋頭 → 蘆洲（17 站）。OSM 轉接器為此新增範圍檔欄位 `variants`。
  - **英文名覆寫**：範圍檔新增 `nameEn`。OSM 英文名過時時以官方寫法覆寫；查不到官方寫法時填 `null`（不顯示，不自行翻譯）。台北車站依官網英文新聞寫 `Taipei Main Station`；廣慈/奉天宮 OSM 仍標「Under construction」，但官網公告 2026-09-02 通車，英文名先不顯示。
  - **座標核對**：以臺北市政府「臺北捷運車站出入口座標」（data.gov.tw 128428，data.taipei 提供 CSV）比對，109 站與最近官方出口距離全部 ≤ 99 公尺（中位數 36 公尺）。此資料集只用於核對，不匯入。
  - 南港展覽館在 OSM 有文湖線、板南線兩個車站節點，採文湖線節點，另一個列入 `ignoredOsm`。

---

## Phase 0 假設

| 編號 | 假設 | 若不成立的影響 |
|---|---|---|
| A-01 | 兩位使用者各有可收信的 Email | 登入方式需改 |
| A-02 | 產品上每位使用者只屬於一個共享空間；資料模型保留多空間能力 | UI 需加空間切換 |
| A-03 | 時區固定 Asia/Taipei、貨幣 TWD | 海外旅行時間顯示 |
| A-04 | 歷史車站與糖鐵資料由使用者與 Claude 協作人工考證，可信度多為 C | 需更多來源或外部協助 |
| A-05 | 使用者不能在網站 UI 直接修改鐵道主資料；只能透過匯入與審核流程 | 需增加回報修正功能 |
| A-06 | 每年約 2,000 張照片、壓縮後平均 1.5 MB（約 3 GB／年） | 影響 D-07 成本估算 |
| A-07 | 乘車時「同時登記上下車站造訪」預設勾選（BR-08） | 使用者若認為轉乘不算造訪，改為預設不勾 |
| A-08 | 遷移車站造訪日期無法判斷時，預設歸入歷史站址探索（BR-33） | 統計歸屬 |
| A-09 | 暫停營運車站預設不列入分母（BR-34） | 完成率數字 |
| A-10 | 深度探索只要求造訪符合視角，不要求生活紀錄參與者也符合（BR-54） | 共同視角深度探索率 |
| A-11 | 外幣花費由使用者手動填入換算金額，不接匯率 API | 統計需手動維護 |
| A-12 | Phase 1–7 不提供 Demo Mode；若需要，使用獨立資料庫專案並常駐標示 | — |
| A-13 | 開發與測試期間所有資料皆為虛構測試資料；正式私人資料只在正式專案 | — |
| A-14 | 各縣市貓咪收藏數中，同一隻貓在兩縣市被遇見時各計一次（BR-109） | 縣市統計加總會大於收藏數，畫面需註明 |
| A-15 | 貓咪相遇不提供「願望清單」種類（未要求） | 需要時新增 `wishlist_kind = cat` |
| A-16 | 被合併個體網址導向目標個體 | — |
