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
| D-07 | 照片儲存：Supabase Storage 或 Cloudflare R2 | 🟡 | Phase 5 前 |
| D-08 | 三個 schema：`rail`／`journal`／`ops` | 🟢 | Phase 2 |
| D-09 | uuid 主鍵 + 永久車站 `code` | 🟢 | Phase 2 |
| D-10 | 統計以 SQL 函式即時計算 | 🟢 | Phase 4 |
| D-11 | 主資料來源：TDX 為主，OSM 與人工考證補充 | 🟢 | Phase 2 |
| D-12 | 列舉值實作：`text + CHECK` | 🟢 | Phase 2 |
| D-13 | 底圖圖磚方案 | 🟡 | Phase 3 |
| D-14 | 環狀線起訖同站的乘車 | 🟡 | Phase 4 |
| D-15 | 套件管理工具：npm | 🟢 | Phase 1 |
| D-16 | TypeScript 7.x 或 6.x | 🟡 | Phase 1 |
| D-17 | 資料庫備份方式與存放位置 | 🟡 | Phase 2 前（首次匯入前） |
| D-18 | Supabase Free 或 Pro；開發用測試專案 | 🟡 | Phase 2 前 |
| D-19 | 照片 EXIF GPS 預設移除 | 🟢 | Phase 5 |
| D-20 | 登入方式與關閉公開註冊 | 🟡（方式）／🟢（關閉註冊） | Phase 4 |
| D-21 | PWA 工具（Serwist） | 🟢 | Phase 7 |
| D-22 | 主資料審核以腳本與報告進行，不做管理 UI | 🟢 | Phase 2 |
| D-23 | 新增文字專用深色衍生色 | 🟡 | Phase 1 |
| D-24 | 暗色模式 | 🟡 | Phase 1 |
| D-25 | 系統劃分（新北捷運各線、觀光鐵道、糖鐵的系統邊界） | 🟡 | Phase 2 |
| D-26 | 貓空纜車不納入 | 🟢 | Phase 2 |
| D-27 | 貓咪路由沿用 `/life`、`/record` 慣例 | ✅ | — |
| D-28 | 貓咪不影響車站狀態（含深度探索）與鐵道完成率 | ✅ | — |
| D-29 | 未確認個體不取編號、不計入收藏數 | ✅ | — |
| D-30 | 合併採 snapshot 可復原、後進先出 | 🟢 | Phase 5 |
| D-31 | AI 貓咪辨識只預留介面 | ✅（不實作）／🟡（未來啟用方式） | 未來 |
| D-32 | `cat_station_associations` 只存手動常駐車站，不參與統計 | 🟢 | Phase 5 |
| D-33 | 收藏編號以每空間計數器取號、永不重用 | 🟢 | Phase 5 |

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
- **推薦**：若選 Supabase Pro → Supabase Storage；若維持 Supabase Free → R2（照片量約 4 個月就會超過 Free 1 GB，假設 A-06）。
- **需使用者決定**：是否接受每月約 $25 的 Supabase Pro。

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

### D-16 TypeScript 版本 🟡
- **背景**：npm `typescript` latest 為 7.0.2（2026-07 發布的新世代版本），6.x 仍可用。
- **決定方式**：Phase 1 以 7.x 建立專案並執行 build、lint；若 Next.js、ESLint 或其他工具不相容，改鎖 6.x 並記錄。

### D-17 備份 🟡
- **背景**：Supabase Free 無自動備份；Pro 有每日備份（保留 7 天），PITR 為額外付費。
- **推薦**：無論方案，皆每週以排程作業執行 `pg_dump`，加密後存到使用者自己的私人雲端儲存（例如 R2 私有 bucket 或使用者 Google Drive），**不得存在 Git repo**。
- **需使用者決定**：備份存放位置、是否接受 GitHub Actions 存放資料庫連線字串作為 Secret。

### D-18 Supabase 方案與開發專案 🟡
- **問題**：Free 方案閒置 1 週會暫停、最多 2 個 active 專案、無備份。
- **推薦**：開發期用 Free（1 個測試專案 + 1 個正式專案剛好 2 個）；正式長期使用時視照片與備份需求評估 Pro。
- **需使用者動作**：Phase 2 前由使用者本人建立 Supabase 專案（Claude 不得代為建立付費服務），或確認雲端容器可執行本機 Supabase（Docker）。

### D-19 EXIF 🟢
- **決定**：上傳時預設移除 EXIF 位置與裝置資訊，保留拍攝時間於資料庫欄位；使用者可逐張選擇保留位置（存於受 RLS 保護的欄位）。

### D-20 登入方式 🟡／關閉註冊 🟢
- **關閉公開註冊**：已決定（私人網站必要）。
- **登入方式待確認**：推薦 Email Magic Link／OTP（無密碼、無須第三方帳號）；可選加 Google 登入。

### D-21 PWA 🟢
- **暫定**：Serwist（@serwist/next 9.6.0）。Phase 7 前確認與 Next.js 16 相容，若不相容改用 Next.js 內建 manifest + 手寫 Service Worker。

### D-22 主資料審核方式 🟢
- **決定**：Phase 2 以 CLI 腳本輸出差異報告（Markdown）供人工審核，核准後套用；不開發網站內管理介面。

### D-23 衍生文字色 🟡
- **背景**：Phase 0 計算對比度，Muted 在 Canvas 上 4.27:1、Accent 在 Surface 上 3.89:1、Rail 在 Surface 上 4.43:1，小字未達 WCAG AA 4.5:1。
- **提議**：新增文字專用深色變體（見 [DESIGN_SYSTEM.md §2.4](./DESIGN_SYSTEM.md#24-衍生文字色phase-0-提出需使用者確認見-d-23)），品牌原色不變。

### D-24 暗色模式 🟡
- **暫定**：Phase 1–7 不做，Token 架構保留切換能力。

### D-25 系統劃分 🟡
- **問題**：完成率以「系統」為單位。需決定：新北捷運的環狀線、淡海輕軌、安坑輕軌是一個系統還是三個；觀光鐵道（例如舊線觀光列車、臺鐵觀光支線）是否獨立於臺鐵；糖鐵各觀光路線是否合為一個系統。
- **暫定**：依 TDX 的 RailSystem 代碼劃分（TRTC、NTMC、NTDLRT、NTALRT、TYMC、TMRT、KRTC、KLRT 各為一個系統）；臺鐵支線屬臺鐵；糖鐵合為一個系統；觀光鐵道中非臺鐵營運者各為一個系統。見 [DATA_SOURCES.md](./DATA_SOURCES.md#2-鐵道系統劃分d-25-暫定)。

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
