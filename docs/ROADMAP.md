# 開發路線圖（ROADMAP）

> 每個 Phase 完成後停止，經使用者確認才進入下一階段。各階段驗收標準見 [ACCEPTANCE_TESTS.md](./ACCEPTANCE_TESTS.md)；目前進度見 [DEVELOPMENT_STATUS.md](./DEVELOPMENT_STATUS.md)。

## 依賴關係

```mermaid
flowchart LR
    P0[Phase 0<br/>規劃與規格] --> P1[Phase 1<br/>基礎網站<br/>Design System]
    P0 --> P2[Phase 2<br/>鐵道主資料庫<br/>官方資料匯入]
    P1 --> P3[Phase 3<br/>互動地圖<br/>搜尋與路線]
    P2 --> P3
    P3 --> P4[Phase 4<br/>雙人登入<br/>解鎖與乘車]
    P4 --> P5[Phase 5<br/>旅行日誌<br/>生活圖鑑與照片]
    P4 --> P6[Phase 6<br/>護照、成就<br/>願望清單]
    P5 --> P6
    P5 --> P7[Phase 7<br/>統計回顧、PWA<br/>備份、安全、部署]
    P6 --> P7
```

> Phase 1 與 Phase 2 技術上可平行，但依「一次一階段」原則依序執行。Phase 2 需要 Supabase 專案（或本機 Supabase）與 TDX 金鑰，需使用者先完成 [DEVELOPMENT_STATUS.md](./DEVELOPMENT_STATUS.md) 所列前置事項。

---

## Phase 0：專案初始化、需求及架構規劃 ✅（本階段）
- **交付**：18 份規格文件（README、CLAUDE.md、.gitignore、docs/ 14 份、docs/modules/RAILWAY_CATS.md）、資料來源研究、技術選型、ERD、業務規則、驗收標準；2026-12-14 追加鐵道貓咪圖鑑需求整合。
- **依賴**：無。
- **不做**：任何程式碼、套件安裝、雲端服務、Migration、部署。

## Phase 1：基礎網站、Design System、共用元件及響應式導覽
> 狀態（2026-12-14）：已實作，等待使用者審閱。驗收結果見 [ACCEPTANCE_TESTS.md](./ACCEPTANCE_TESTS.md#phase-1-驗收結果2026-12-14雲端容器實測)。E2E 與 axe 已提前於 Phase 1 納入 CI。
- **交付**
  - Next.js 專案骨架（App Router、TypeScript strict、ESLint、Prettier）、目錄結構依 [ARCHITECTURE.md §4](./ARCHITECTURE.md#4-分層與模組劃分)。
  - Tailwind v4 Design Tokens（[DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md)）、字型載入、探索／回憶雙模式。
  - shadcn/ui 基礎元件、AppShell、BottomNav（手機）、SideNav（桌面）、PageHeader、EmptyState、Skeleton、ErrorState。
  - 五大入口頁面殼（無資料，顯示空白狀態，不放假資料）。
  - `/design` 元件展示頁（僅開發環境可見）。
  - Vitest、Playwright、axe 基礎設定；GitHub Actions CI（lint、typecheck、test）。
  - `.env.example`、機密掃描。
- **依賴**：Phase 0。
- **不做**：登入、資料庫、地圖。

## Phase 2：鐵道主資料庫、官方資料匯入及歷史車站架構
- **交付**
  - Supabase 專案連線（本機或測試專案）、`rail` 與 `ops` schema Migration、PostGIS、RLS（rail 唯讀）。
  - 匯入腳本：TDX（臺鐵、高鐵、各捷運、阿里山林鐵）→ `source_records` → `rail`；冪等、dry-run、差異報告。
  - 捷運轉乘站合併規則、路段建立（相鄰站）與里程（官方距離優先）、線型匯入與路段切分。
  - 歷史車站人工考證資料格式（YAML／CSV + 來源欄位）與匯入流程。
  - `/settings/data/sources` 資料來源與顯名頁。
  - 資料品質報告（各系統站數、缺座標、缺里程、未審核項目）——**數字來自匯入結果，不預先假設**。
- **依賴**：Phase 0；使用者提供 TDX 金鑰與 Supabase 專案（或確認本機 Docker 可用）。
- **不做**：私人資料表、地圖 UI。
- **2026-12-14 拆分（使用者決定）**
  - **2A（已完成，待審閱）**：容器內拋棄式 PostgreSQL + PostGIS（D-40）、`rail`／`ops` Migration、權限與 RLS、系統種子（資料來源、業者、D-25 的 12 個系統）、冪等匯入程式（TDX 轉接器、人工考證格式、轉乘合併審核、差異與品質報告）、資料來源頁、資料庫 CI；以虛構測試路網驗證。
  - **2B（2026-12-15 起不用 TDX，D-48）**：臺鐵改用 data.gov.tw（已實作）、林鐵 data.gov.tw（使用者提供原始檔，D-49）、高鐵與捷運輕軌 OSM（經可用鏡像＋官方核對，D-50）；使用者審核差異報告與轉乘合併清單後寫入、真實資料品質報告、線型（Shape）匯入與路段切分；全部在容器內的資料庫進行（D-47）。Migration 與資料送進 Supabase 延到 Phase 3（D-18）。
  - **2B 完成（2026-12-15，D-52）**：11 個系統、548 站寫入容器內資料庫；線型（Shape）匯入、路段切分與里程估算移到 Phase 3。
  - 觀光鐵道（B-6）先不收錄；備份（D-17）延到 Phase 4 前決定。

## Phase 3：互動式地圖、車站搜尋、圖層及鐵道路線
- **交付**：MapLibre 地圖與底圖方案（D-13）、線型匯入與路段切分、OSM 線型估算里程（自 Phase 2B 移入，D-52）、系統圖層、車站點位與群聚、轉乘群組、搜尋（含歷史站名）、附近車站、篩選、歷史圖層、車站頁（主資料部分）、路線頁與站序圖、地圖列表替代檢視；**預留貓咪圖層介面**（圖層開關與空狀態，無資料）。
- **依賴**：Phase 1、Phase 2。
- **拆分（D-54）**：
  - **3A（2026-12-15 完成，PR #6）**：靜態匯出鐵道資料（D-53）、轉乘群組 32 組與舊站名 5 個（D-55）、`/map`（MapLibre、OpenFreeMap、群聚、轉乘膠囊、搜尋含舊名、附近車站、系統圖層、歷史與貓咪圖層空白狀態、列表檢視）、路線頁與站序圖、車站頁與站址頁。路線以站間直線示意。
  - **3B（2026-12-15 完成，PR #7 待審）**：OSM 軌道線型 549 段（11 個系統，D-60）；地圖改畫真實走向（線型檔在地圖繪製後才下載，缺線型路段以虛線示意）；287 段補估算里程，路線頁標示「約」「估算」，官方里程不覆寫。底圖未改動（D-59）。
  - **延後**：縣市／行政區篩選（`county_code` 尚無資料，需行政區界資料）、造訪狀態篩選與完成率（Phase 4）、官方路線代表色（需官方佐證）。

## Phase 4：雙人登入、共享空間、車站解鎖、乘車及共同足跡
- **交付**：Supabase Auth、邀請流程、`journal` 核心表（profiles、workspaces、members、invitations、trips 基礎、station_visits、train_rides、ride_segments、participants）、RLS 與測試、快速解鎖、區間乘車與路徑選擇、車站狀態計算函式、四種視角、路線完成率與里程、軟刪除與復原。
- **依賴**：Phase 3。
- **上線**：使用者建立 Supabase Free 專案並設定 GitHub Secrets → 手動執行「套用資料庫」「建立第一位使用者」工作流程 → 確認後部署 Vercel Hobby → 兩人實測（[DEPLOYMENT.md](./DEPLOYMENT.md)，D-61）。部署前需決定備份（D-17）與寄信方式（D-62）。
- **移到 Phase 5**：深度探索（BR-04、BR-04b，需要生活紀錄表）；地圖上已搭乘路段上色。

## Phase 5：旅行日誌、生活圖鑑、照片、心得及花費
- **交付**：旅行 CRUD、時間軸、旅行地圖、日曆、生活圖鑑（分類、自訂欄位、品項、標籤、地點）、照片上傳（EXIF 處理、私有儲存、簽名網址）、reviews、expenses、歷史補登；**鐵道貓咪圖鑑**（個體、相遇、三種新增路徑、照片、圖鑑頁、個體頁、相遇時間軸、確認身分、合併與復原、最愛、車站頁貓咪專區、旅行時間軸整合、地圖貓咪圖層串接、規則式候選建議）。
- **依賴**：Phase 4；照片儲存方案確認（D-07）。

## Phase 6：鐵道護照、成就及願望清單
- **交付**：原創 SVG 紀念章產生器、護照頁、歷史收藏、成就定義與計算、願望清單與轉換、地圖願望圖層；**六項貓咪成就**。
- **依賴**：Phase 4、Phase 5。

## Phase 7：統計、年度回顧、PWA、備份、安全測試及部署
- **交付**：完整統計頁（含貓咪統計）、年度回顧（含年度貓咪回顧）、PWA（安裝、離線瀏覽）、資料匯出、軟刪除排程清除、備份排程與還原演練、安全檢查（RLS 全表測試、機密掃描、相依套件稽核、安全標頭）、正式部署（**需使用者確認**）。
- **依賴**：Phase 5、Phase 6。
- **注意**：上線前以實機重新量測地圖效能（驗收 3-8，D-60）；必要時再評估底圖優化（例如自存台灣底圖檔）。

---

## 後續可能（未排入）
鐵道路網示意圖、印章簿 PDF 匯出、「去年今天」、其他國家鐵道、**AI 貓咪個體辨識建議**（D-31）。均需使用者另行確認。
