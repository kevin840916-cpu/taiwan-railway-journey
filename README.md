# 我們的鐵道日記｜Our Railway Journey

> **一站一故事，一起走遍台灣。**

一對伴侶共同使用的私人 Web App：以全台灣鐵道車站為探索基地，結合鐵道足跡、車站收集、地方生活體驗、鐵道貓咪圖鑑、雙人旅行日誌與共同記憶，目標是可以持續使用十年以上的雙人生活探索資料庫。

- 收錄範圍：臺鐵、台灣高鐵、阿里山林業鐵路、觀光鐵道、糖業鐵道、台北捷運、新北捷運及輕軌、桃園捷運、台中捷運、高雄捷運及輕軌、歷史車站。
- 語言：繁體中文｜時區：Asia/Taipei｜貨幣：TWD
- 性質：**私人使用**，邀請制，不公開、不提供社群功能。

## 目前狀態
**Phase 1：基礎網站、Design System、共用元件及響應式導覽**（已實作，等待審閱）。目前只有網站外框與空白頁面，尚未有資料庫、登入、地圖或部署。
最新進度請見 [docs/DEVELOPMENT_STATUS.md](docs/DEVELOPMENT_STATUS.md)。

## 文件導覽
| 文件 | 說明 |
|---|---|
| [CLAUDE.md](CLAUDE.md) | Claude Code 每次工作必讀的開發規範與文件索引 |
| [docs/PROJECT_OVERVIEW.md](docs/PROJECT_OVERVIEW.md) | 專案願景、使用對象、產品定位、範圍 |
| [docs/PRD.md](docs/PRD.md) | 產品需求與功能優先順序 |
| [docs/BUSINESS_RULES.md](docs/BUSINESS_RULES.md) | 車站解鎖、乘車、轉乘、歷史車站、雙人足跡計算規則 |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | 技術架構、模組劃分、部署與成本 |
| [docs/DATABASE.md](docs/DATABASE.md) | 資料表設計、ERD、索引、刪除規則 |
| [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md) | 鐵道資料來源研究、授權、匯入計畫、參考產品研究 |
| [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) | 色彩、字體、間距、元件、地圖樣式、紀念章 |
| [docs/UI_SPEC.md](docs/UI_SPEC.md) | 各頁版型、操作流程、空白／載入／錯誤狀態 |
| [docs/ROUTES.md](docs/ROUTES.md) | 網站路由與頁面權限 |
| [docs/SECURITY.md](docs/SECURITY.md) | 帳號、RLS、照片、位置隱私、備份 |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Phase 0–7 開發階段與依賴 |
| [docs/ACCEPTANCE_TESTS.md](docs/ACCEPTANCE_TESTS.md) | 各階段驗收標準 |
| [docs/DECISIONS.md](docs/DECISIONS.md) | 架構決策、假設與待確認事項 |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | 正式環境上線步驟 |
| [docs/DEVELOPMENT_STATUS.md](docs/DEVELOPMENT_STATUS.md) | 目前進度、阻礙與下一步 |
| [docs/modules/RAILWAY_CATS.md](docs/modules/RAILWAY_CATS.md) | 鐵道貓咪圖鑑模組規格 |

## 開發方式
本專案 100% 在 Claude Code 雲端環境開發，所有變更經工作分支與 Pull Request 審查後才合併至 `main`。機密資訊不進入 Git。

常用指令（Node.js 22 以上，皆在雲端容器或 GitHub Actions 執行，使用者不需在本機安裝）：

| 指令 | 用途 |
|---|---|
| `npm ci` | 依 lockfile 安裝套件 |
| `npm run dev` | 開發伺服器（`/design` 可看 Design System 展示頁） |
| `npm run build` | 正式建置 |
| `npm run lint`／`npm run typecheck`／`npm run format:check` | 程式碼檢查 |
| `npm run check:tokens` | 檢查元件沒有寫死色碼 |
| `npm test` | Vitest 單元測試 |
| `npm run test:e2e` | 建置後執行 Playwright E2E 與 axe 無障礙測試 |
| `npm run db:local -- start` | 啟動容器內拋棄式 PostgreSQL + PostGIS，印出 `DATABASE_URL` |
| `npm run db:reset` | 重建本機資料庫：套用全部 migration 與系統種子（只接受 localhost） |
| `npm run test:db` | 資料庫測試（權限、約束、冪等匯入；需 `DATABASE_URL`） |
| `npm run import -- <tdx-fetch\|tdx\|manual\|quality> …` | 鐵道主資料匯入（預設 dry-run，`--apply` 才寫入；說明見 `scripts/import/cli.mts`） |

## 資料來源與授權
鐵道資料來源及其授權顯名列於 [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md)，並於網站「設定 → 鐵道資料來源與授權」（`/settings/data/sources`）顯示。本專案不使用任何參考產品的原始碼、品牌識別或受著作權保護的設計素材。
