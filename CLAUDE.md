# CLAUDE.md — 我們的鐵道日記（taiwan-railway-journey）

> 每次開啟新的 Claude Code 工作階段，**先讀本檔與 [docs/DEVELOPMENT_STATUS.md](docs/DEVELOPMENT_STATUS.md)**，再依任務閱讀相關規格。本檔保持精簡，細節放 docs/。

## 1. 專案一句話
兩人共用的私人 Web App：以全台鐵道車站為基地，記錄車站造訪、鐵道乘車、旅行與生活體驗。繁體中文、Asia/Taipei、TWD。詳見 [docs/PROJECT_OVERVIEW.md](docs/PROJECT_OVERVIEW.md)。

## 2. 工作方式（必須遵守）
1. **100% 雲端開發**：不要求使用者在本機安裝任何工具。
2. **一次只做一個 Phase**，完成後停止，等待使用者確認。目前階段見 DEVELOPMENT_STATUS.md。
3. 在工作分支開發，**不得直接修改或合併 `main`**。完成後 commit、push、開 draft PR。
4. 先規劃、後執行、分段驗收；最小範圍修改，不做無關重構。
5. 所有決策與進度寫入 docs/（[DECISIONS.md](docs/DECISIONS.md)、[DEVELOPMENT_STATUS.md](docs/DEVELOPMENT_STATUS.md)），不只留在對話中。
6. 文件彼此一致；修改規格時同步更新所有引用處。
7. 未實際執行並取得結果，不得宣稱「已完成／已測試／已部署」。

## 3. 絕對禁止
- 提交 API 金鑰、密碼、`.env`、正式照片、私人位置與旅行資料。
- 建立付費服務、正式資料庫、公開部署（需使用者明確同意）。**零付費原則**（D-46）：只用免費方案；需綁卡或可能扣款的服務也視同付費。
- **虛構鐵道資料**：座標、站序、車站總數、路線線型、里程。查不到就記錄阻礙，不猜測。
- 在前端硬編碼統計數字或分母。
- 以示範登入取代正式權限；示範資料混入正式資料。
- 複製參考產品的原始碼、品牌識別或受著作權保護的素材。
- 範圍外功能：AI 推薦（含 AI 貓咪辨識，只預留介面）、即時列車、3D 展望、公開社群。

## 4. 核心業務規則摘要（完整見 [docs/BUSINESS_RULES.md](docs/BUSINESS_RULES.md)）
- **車站狀態**：未造訪 → 曾經過（搭車經過）→ 已解鎖（實際造訪，不限交通方式）→ 深度探索（該次造訪關聯 ≥ 1 筆生活紀錄）。
- **GPS 不自動解鎖**，必須使用者確認；不持續追蹤位置。
- **造訪與乘車獨立**：開車到站只解鎖車站；搭車經過只計路段完乘。
- 重複造訪保留每筆紀錄，解鎖數只算一次。
- **跨系統轉乘站各自獨立**計數（可群組顯示）；同系統多線共用站只算一次。
- **歷史車站**：身分與站址分離；未通車、位置不明、不可合法造訪者不入預設分母；現行與歷史完成率分開。
- **雙人視角**：我的／另一半的／任一人／兩人共同（同一筆紀錄兩人皆為參與者）。首頁預設兩人共同。
- 鐵道主資料更新不得破壞私人紀錄（主資料不硬刪除、車站 `code` 永不變更）。
- **鐵道貓咪圖鑑**：個體與相遇分離；次數與日期由相遇計算；未確認個體不取編號；合併只能手動且可復原；**不影響車站狀態與鐵道完成率**；精確相遇位置私人；不做 AI 辨識（只預留）。規格見 [docs/modules/RAILWAY_CATS.md](docs/modules/RAILWAY_CATS.md)。

## 5. 技術概要（完整見 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)）
Next.js App Router + TypeScript strict｜Tailwind v4 + shadcn/ui + Lucide｜MapLibre GL JS｜Supabase（PostgreSQL + PostGIS + Auth + RLS + Storage）｜Zod｜Vitest｜Playwright（`--trace off`）｜Vercel。
分層：`app/`（路由）→ `features/`（UI）→ `domain/`（純業務邏輯）→ `data/`（唯一可存取 Supabase）。
Next.js 16 與舊版差異大，寫程式前先查 `node_modules/next/dist/docs/`（見 [AGENTS.md](AGENTS.md)）。TypeScript 鎖 6.0.x（D-16）。
提交前執行：`npm run format:check && npm run lint && npm run typecheck && npm run check:tokens && npm test && npm run test:e2e`；動到資料庫或匯入程式時另跑 `npm run db:local -- start` 後 `DATABASE_URL=… npm run test:db`（D-40）。

## 6. 設計概要（完整見 [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md)）
現代地圖（探索模式）× 日系旅行手帳（回憶模式）。Primary `#46624F`、Canvas `#F5F0E5`、Surface `#FFFCF6`、Accent `#B66C59`。狀態：未造訪 `#B9B9B9`、曾經過 `#D1AB59`、已解鎖 `#64876B`、深度探索 `#B66C59`，**一律搭配圖示與文字**。Mobile First，點擊區域 ≥ 44×44px。色碼只透過 Design Tokens 使用。

## 7. 文件索引
| 文件 | 內容 |
|---|---|
| [docs/DEVELOPMENT_STATUS.md](docs/DEVELOPMENT_STATUS.md) | 目前進度、阻礙、下一步（**必讀**） |
| [docs/PROJECT_OVERVIEW.md](docs/PROJECT_OVERVIEW.md) | 願景、定位、範圍 |
| [docs/PRD.md](docs/PRD.md) | 功能需求與優先順序 |
| [docs/BUSINESS_RULES.md](docs/BUSINESS_RULES.md) | 計算規則（BR-xx，唯一真實來源） |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | 技術架構、目錄、成本 |
| [docs/DATABASE.md](docs/DATABASE.md) | 資料表、ERD、索引、刪除規則 |
| [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md) | 鐵道資料來源、授權、匯入計畫 |
| [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) | 色彩、字體、元件、地圖樣式 |
| [docs/UI_SPEC.md](docs/UI_SPEC.md) | 各頁版型與狀態 |
| [docs/ROUTES.md](docs/ROUTES.md) | 路由與權限 |
| [docs/SECURITY.md](docs/SECURITY.md) | 帳號、RLS、照片、位置、備份 |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Phase 0–7 交付與依賴 |
| [docs/ACCEPTANCE_TESTS.md](docs/ACCEPTANCE_TESTS.md) | 各階段驗收標準 |
| [docs/DECISIONS.md](docs/DECISIONS.md) | 架構決策、假設、待確認事項 |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | 正式環境上線步驟（Supabase、GitHub Secrets、Vercel） |
| [docs/modules/RAILWAY_CATS.md](docs/modules/RAILWAY_CATS.md) | 鐵道貓咪圖鑑模組規格 |

## 8. 每次工作結束前
1. 更新 DEVELOPMENT_STATUS.md（完成、未完成、阻礙、下一步）。
2. 新決策寫入 DECISIONS.md。
3. 執行該階段驗收（ACCEPTANCE_TESTS.md）並如實記錄結果。
4. commit、push 工作分支、更新 PR 說明。
