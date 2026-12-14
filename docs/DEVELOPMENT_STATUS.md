# 開發狀態（DEVELOPMENT_STATUS）

> **每次新工作階段必讀。** 每次工作結束前更新本檔。
> 最後更新：2026-12-14｜工作分支：`claude/zen-mccarthy-x06r8j`

---

## 目前階段
**Phase 1 已完成並合併至 main**（PR #1，2026-12-14）。合併後依使用者指示執行 **D-34 方案 A（介面中文改用裝置內建黑體）**，於新的 draft PR 等待審閱。
Phase 0 已完成。下一階段 Phase 2 **尚未開始**，需使用者確認並完成前置事項（B-1、B-3、D-18）後才可進行。

## Phase 1 已完成事項（2026-12-14）
使用者指示：「開始執行 Phase 1，D-23 同意，暗色模式不做」。
- [x] Next.js 16.5.1 專案骨架（App Router、TypeScript strict、Turbopack、ESLint、Prettier），TypeScript 實測後鎖定 6.0.x（D-16）。
- [x] Design Tokens（`src/app/globals.css`）：品牌色、D-23 衍生文字色、狀態色、表單邊框色（D-36）、探索／回憶雙模式、字級、圓角、陰影、焦點環、減少動畫；不做暗色模式（D-24）。
- [x] 字型：Inter、Noto Serif TC 以 `next/font` 自託管，介面中文使用裝置內建黑體（D-34 方案 A）；`lang="zh-Hant-TW"`、`viewport-fit=cover`、noindex。
- [x] shadcn/ui 基礎元件 18 個，尺寸放大到觸控 44px、圓角對齊規格（D-39）。
- [x] 版面：AppShell（跳至主要內容）、BottomNav（手機 5 格＋安全區域）、SideNav（平板 72px 圖示列、桌面 240px 可收合）、UserMenu、Page、PageHeader。
- [x] 共通狀態：EmptyState、ErrorState、PageSkeleton；車站狀態標籤（原創 SVG 圖示＋文字）。
- [x] 頁面：`/` → `/map`、五大入口與 `/settings` 頁面殼（如實的空白狀態，無假資料）、`(app)` 的 loading／error、404、`robots.txt`、`/api/health`、`/design` 展示頁（只在開發模式）。
- [x] 測試與 CI：Vitest 41 項、Playwright 38 項（含 axe 12 項）；`check:tokens`；GitHub Actions CI（格式、lint、型別、Token、單元、建置、E2E、gitleaks）；`.env.example`。
- [x] 驗收：1-1～1-8、1-10 通過（本機與 GitHub Actions CI 皆成功）；1-9 部分通過（需 iPhone 實機目視）。結果見 [ACCEPTANCE_TESTS.md](./ACCEPTANCE_TESTS.md#phase-1-驗收結果2026-12-14雲端容器實測)。

## Phase 1 發現與注意事項
- **repo 目前為公開（public）**：任何人都能看到程式碼與 docs/ 規格。目前沒有私人資料，但專案定位為私人網站；若要改為私人 repo，需由使用者在 GitHub 設定變更（改為私人後 GitHub Actions 會開始計算免費分鐘數）。
- ~~中文字型傳輸量超過 300KB 目標~~：使用者採用 D-34 方案 A，已改為裝置內建黑體，手機地圖頁 490KB → 約 47KB、回憶模式頁 863KB → 約 273KB（驗收 1-11）。
- 類別合併工具 `cn` 會把自訂字級（`text-nav`）誤判為顏色而刪除，已在 `src/lib/utils.ts` 註冊並加測試；新增自訂 `--text-*` Token 時要同步註冊。
- `@axe-core/playwright` 會自動安裝較新的 playwright-core，造成型別衝突；已明確鎖定 `playwright-core@1.63.0`。
- 雲端容器的 Docker 用戶端已安裝但 daemon 未啟動（影響 B-3 的本機 Supabase 選項）。
- Next.js 16 的 middleware 已改名為 `proxy.ts`（Phase 4 權限檢查使用）。

## Phase 1 未做（依規劃屬於後續 Phase）
- 全域「＋ 紀錄」浮動按鈕（D-37，Phase 4）。
- 登入、帳號、資料庫、地圖、任何鐵道資料。
- 原創貓掌 SVG、回憶模式元件（Phase 5–6）。

## Phase 0 已完成事項
- [x] 確認雲端開發環境：Node.js v22.23、npm、git、gh 可用；對外網路可連線 TDX、data.gov.tw、林鐵、台糖、文資網、OSM、App Store、npm registry。
- [x] 確認 repo 為全新專案（僅有 GitHub 初始化 README.md），使用既有工作分支。
- [x] 研究參考產品：鐵道誌、軌島、ExploreStamp、Inkstamp Map、Polarsteps、Day One、Wanderlog（結果見 [DATA_SOURCES.md §8](./DATA_SOURCES.md#8-參考產品研究)）。
- [x] 研究官方鐵道資料來源：TDX API 規格、data.gov.tw、阿里山林鐵、台糖、文資開放資料、OSM、各業者官網（[DATA_SOURCES.md](./DATA_SOURCES.md)）。
- [x] 查詢技術套件目前穩定版本與授權（npm registry）、雲端服務免費額度（[ARCHITECTURE.md](./ARCHITECTURE.md)）。
- [x] 建立 17 份規格文件（README、CLAUDE.md、.gitignore、docs/ 14 份）。
- [x] **追加需求：鐵道貓咪圖鑑**（2026-12-14）——新增 `docs/modules/RAILWAY_CATS.md`，並修訂 CLAUDE.md、README 與 docs/ 下 13 份規格（DATA_SOURCES.md 不受影響，未修改）。使用者已確認：路由沿用 `/life`、`/record`（D-27）、貓咪不影響車站狀態（D-28）、未確認個體不取編號（D-29）。
- [x] 文件一致性交叉檢查。
- [x] 於工作分支建立本機 commit（初版 `103e75c`；貓咪需求整合為後續 commit）。
- [x] 推送工作分支並開立 draft PR（2026-12-14 首次推送曾因 GitHub 403 受阻，權限恢復後已推送；未合併 main）。

## 未完成／刻意不做（Phase 0 範圍外）
- 未建立任何程式碼、`package.json`、套件安裝。
- 未建立 Supabase、Vercel、R2 或任何雲端服務。
- 未執行資料庫 Migration。
- 未匯入任何鐵道資料（文件中沒有正式車站總數、座標、站序、線型）。
- 未部署。

## 阻礙與待使用者處理

| # | 項目 | 影響階段 | 需要的動作 |
|---|---|---|---|
| B-0 | ~~GitHub 推送權限 403~~ | — | **已解決**（2026-12-14 權限恢復，推送成功） |
| B-1 | **TDX API 金鑰** | Phase 2 | 使用者至 https://tdx.transportdata.tw/register 註冊並等待審核，取得 Client Id／Secret；以 Claude Code 雲端環境的秘密設定提供（不可貼在對話或提交到 Git） |
| B-2 | TDX 方案頁與授權條款頁為 JS 頁面，無法讀取 | Phase 2 | 使用者以瀏覽器確認訂閱方案（是否免費、頻率）與顯名要求 |
| B-3 | Supabase 專案 | Phase 2 | 決定 Free／Pro（D-18），由使用者本人建立專案；或在雲端容器啟動 Docker 使用本機 Supabase（Phase 1 檢查：Docker 用戶端已安裝，daemon 未啟動，可行性待 Phase 2 驗證） |
| B-4 | 文資開放資料下載被截斷、geo 端點 HTTP 500 | Phase 2 | 重試或改用其他端點／人工查詢 |
| B-5 | 台糖景點列表第 2、3 頁、國家文化資產網查詢需 JS | Phase 2 | 以 Playwright 擷取或人工整理 |
| B-6 | 觀光鐵道收錄範圍未定義 | Phase 2 | 使用者確認要收錄哪些觀光鐵道 |

## 待使用者確認的決策（摘要，詳見 [DECISIONS.md](./DECISIONS.md)）
- ~~Phase 1 前~~：D-16 已實測決定（TS 6.0）；D-23 已同意；D-24 不做。
- ~~Phase 3 前~~：D-34 已決定採用方案 A 並完成實作。
- **人工驗收**：1-9 安全區域需 iPhone 實機目視。
- **Phase 2 前**：D-17 備份存放、D-18 Supabase 方案、D-25 系統劃分、B-6 觀光鐵道範圍。
- **Phase 3 前**：D-13 底圖。
- **Phase 4 前**：D-14 環狀線乘車、D-20 登入方式；假設 A-07～A-10 的業務規則。
- **Phase 5 前**：D-07 照片儲存（與 D-18 連動）；貓咪假設 A-14～A-16。
- **未來**：D-31 AI 貓咪辨識的啟用方式。

## 下一步
1. 使用者審閱 D-34 字型調整的 draft PR（Phase 1 已合併）。
   - 人工驗收：1-9 安全區域需 iPhone 實機目視；字型改為裝置內建黑體後，也請在 iPhone 與電腦上看一次中文顯示。
2. Phase 2 前置（需使用者處理）：B-1 TDX 金鑰、B-2 TDX 方案與授權確認、B-3／D-18 Supabase 方案與專案、D-17 備份、D-25 系統劃分、B-6 觀光鐵道範圍。
3. 使用者確認後才開始 [Phase 2](./ROADMAP.md#phase-2鐵道主資料庫官方資料匯入及歷史車站架構)。

## 變更紀錄
| 日期 | 階段 | 摘要 |
|---|---|---|
| 2026-12-14 | Phase 0 | 建立全部規格文件、資料來源與參考產品研究、技術選型、ERD、業務規則與驗收標準 |
| 2026-12-14 | Phase 0 追加 | 整合鐵道貓咪圖鑑：6 張新表（cats、cat_encounters、cat_encounter_participants、cat_station_associations、cat_favorites、cat_merges）＋取號計數器、BR-100～112、4 條路由、UI／設計／安全／路線圖／驗收更新、D-27～D-33 |
| 2026-12-14 | Phase 1 | Next.js 16.5 骨架、Design Tokens、shadcn 元件、響應式導覽、頁面殼、Vitest／Playwright／axe、CI 與 gitleaks；D-16、D-23、D-24 定案，新增 D-34～D-39 |
| 2026-12-14 | Phase 1 追加 | PR #1 合併後，依使用者決定實作 D-34 方案 A：移除 Noto Sans TC 網頁字型，介面中文用裝置內建黑體；首屏字型 490KB → 約 47KB；新增字型預算 E2E 測試（驗收 1-11） |
