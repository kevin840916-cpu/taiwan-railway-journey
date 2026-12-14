# 開發狀態（DEVELOPMENT_STATUS）

> **每次新工作階段必讀。** 每次工作結束前更新本檔。
> 最後更新：2026-12-14｜工作分支：`claude/zen-mccarthy-x06r8j`

---

## 目前階段
**Phase 0：專案初始化、需求及架構規劃 — 已完成，等待使用者審閱。**
下一階段 Phase 1 **尚未開始**，需使用者確認後才可進行。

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
- [ ] **推送工作分支與開立 draft PR：受阻**（2026-12-14 推送時 GitHub 回應 403，Claude 對此 repo 沒有 GitHub 存取權，見 B-0）。

## 未完成／刻意不做（Phase 0 範圍外）
- 未建立任何程式碼、`package.json`、套件安裝。
- 未建立 Supabase、Vercel、R2 或任何雲端服務。
- 未執行資料庫 Migration。
- 未匯入任何鐵道資料（文件中沒有正式車站總數、座標、站序、線型）。
- 未部署。

## 阻礙與待使用者處理

| # | 項目 | 影響階段 | 需要的動作 |
|---|---|---|---|
| B-0 | **GitHub 推送權限**：push 回應 403「Claude doesn't have GitHub access」 | Phase 0 收尾 | 使用者於 https://claude.ai/connect-github 重新連結 GitHub，並確認 Claude GitHub App 已安裝在此 repo；之後推送 `claude/zen-mccarthy-x06r8j` 並開 draft PR |
| B-1 | **TDX API 金鑰** | Phase 2 | 使用者至 https://tdx.transportdata.tw/register 註冊並等待審核，取得 Client Id／Secret；以 Claude Code 雲端環境的秘密設定提供（不可貼在對話或提交到 Git） |
| B-2 | TDX 方案頁與授權條款頁為 JS 頁面，無法讀取 | Phase 2 | 使用者以瀏覽器確認訂閱方案（是否免費、頻率）與顯名要求 |
| B-3 | Supabase 專案 | Phase 2 | 決定 Free／Pro（D-18），由使用者本人建立專案；或確認雲端容器可執行 Docker 以使用本機 Supabase |
| B-4 | 文資開放資料下載被截斷、geo 端點 HTTP 500 | Phase 2 | 重試或改用其他端點／人工查詢 |
| B-5 | 台糖景點列表第 2、3 頁、國家文化資產網查詢需 JS | Phase 2 | 以 Playwright 擷取或人工整理 |
| B-6 | 觀光鐵道收錄範圍未定義 | Phase 2 | 使用者確認要收錄哪些觀光鐵道 |

## 待使用者確認的決策（摘要，詳見 [DECISIONS.md](./DECISIONS.md)）
- **Phase 1 前**：D-16 TypeScript 版本（可由 Phase 1 實測決定）、D-23 衍生文字色、D-24 暗色模式。
- **Phase 2 前**：D-17 備份存放、D-18 Supabase 方案、D-25 系統劃分、B-6 觀光鐵道範圍。
- **Phase 3 前**：D-13 底圖。
- **Phase 4 前**：D-14 環狀線乘車、D-20 登入方式；假設 A-07～A-10 的業務規則。
- **Phase 5 前**：D-07 照片儲存（與 D-18 連動）；貓咪假設 A-14～A-16。
- **未來**：D-31 AI 貓咪辨識的啟用方式。

## 下一步（Phase 1，需使用者確認後執行）
1. 建立 Next.js 16 + TypeScript + Tailwind v4 專案骨架（驗證 TypeScript 7 相容性，D-16）。
2. 建立 Design Tokens、字型、雙模式。
3. 安裝 shadcn/ui 基礎元件；建立 AppShell、BottomNav、SideNav、共用狀態元件。
4. 五大入口頁面殼（空白狀態，無假資料）。
5. Vitest、Playwright、axe、CI、`.env.example`、機密掃描。
6. 依 [ACCEPTANCE_TESTS.md Phase 1](./ACCEPTANCE_TESTS.md#phase-1基礎網站與-design-system) 驗收。

## 變更紀錄
| 日期 | 階段 | 摘要 |
|---|---|---|
| 2026-12-14 | Phase 0 | 建立全部規格文件、資料來源與參考產品研究、技術選型、ERD、業務規則與驗收標準 |
| 2026-12-14 | Phase 0 追加 | 整合鐵道貓咪圖鑑：6 張新表（cats、cat_encounters、cat_encounter_participants、cat_station_associations、cat_favorites、cat_merges）＋取號計數器、BR-100～112、4 條路由、UI／設計／安全／路線圖／驗收更新、D-27～D-33 |
