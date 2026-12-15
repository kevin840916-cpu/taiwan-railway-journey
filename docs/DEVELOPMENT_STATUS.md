# 開發狀態（DEVELOPMENT_STATUS）

> **每次新工作階段必讀。** 每次工作結束前更新本檔。
> 最後更新：2026-12-15（Phase 2B 臺鐵，不用 TDX）｜工作分支：`claude/zen-mccarthy-x06r8j`

---

## 目前階段
**Phase 2B 進行中：臺鐵與阿里山林鐵（4 條路線）已匯入容器內資料庫**（2026-12-15，使用者同意後 `--apply`）。使用者決定**不用 TDX**（D-48），臺鐵改用 data.gov.tw；阿里山林鐵改由使用者下載提供（D-49），已在使用者同意後寫入；高鐵、捷運、輕軌改用 OSM（經可用鏡像）＋官方核對（D-50），高鐵已在使用者同意後寫入；台北捷運、新北捷運、淡海輕軌、安坑輕軌已在使用者同意後寫入；**桃園捷運已試跑、等使用者同意寫入**。
- Phase 2A 已合併至 main（PR #3）。
- Phase 0、Phase 1 已合併（PR #1）；D-34 字型調整已合併（PR #2）；Phase 2A 已合併（PR #3）。
- 目前沒有匯入任何真實鐵道資料；所有匯入規則都以明確標示的虛構測試路網驗證。
- **零付費原則（D-46，2026-12-15）**：只用免費方案；需綁卡或可能扣款的服務一律先取得使用者明確同意。目前專案沒有產生任何費用。

## Phase 2B 準備（2026-12-15）
使用者指示：「開始準備 Phase 2B」，並選擇：TDX 金鑰用環境變數由使用者自己填；Supabase 採 Free；先合併 PR #3；2B 只在容器內做。
- [x] 確認連線：Node 內建 `fetch` 可直接連 TDX（無金鑰回 401）；`api.supabase.com` HTTPS 可連；**Supabase 資料庫埠（5432、6543）無法連線**，雲端環境不支援直連資料庫（D-47）。
- [x] Supabase 定案 Free，專案延到 Phase 3 才建立（D-18）。
- [x] 雲端環境已存設定腳本：新工作階段自動安裝 PostgreSQL 16、PostGIS、專案套件（手動執行成功；**首次自動執行待新工作階段驗證**）。
- [x] CI 修正：GitHub 的 PostGIS 映像檔預裝 PostGIS 在 `public`，CI 改為先移除再套用；migration 加入防呆（PostGIS 不在 `extensions` 時以中文訊息停止）。
- [x] D-46 零付費原則寫入 DECISIONS、ARCHITECTURE、CLAUDE.md；D-07、D-17 改為只在免費選項中決定。

## Phase 2A 已完成事項（2026-12-14）
使用者指示：「開始執行 Phase 2」，並選擇：先做 2A、金鑰之後給；容器內 PostgreSQL、Supabase 專案之後建；先合併 PR #2；採用 D-25 暫定劃分、觀光鐵道先不收錄、備份延到 Phase 4。
- [x] 容器內拋棄式 PostgreSQL 16.16 + PostGIS 3.4.2（`npm run db:local`），bootstrap 模擬 Supabase 的 `anon`／`authenticated`／`service_role`（D-40）。
- [x] Migration 4 個（`supabase/migrations/`）：extensions、`rail` 12 張表、`ops` 4 張表、權限與 RLS；與設計稿差異見 D-45。
- [x] 系統種子（`supabase/seed/system/`）：資料來源 7 個（授權未確認者如實標示）、業者 9 個、系統 12 個；**沒有任何車站、座標、站序或里程**。
- [x] 匯入程式（`scripts/import/`）：正規化快照、冪等寫入（`source_records` + `payload_hash`）、修訂紀錄、改名→別名、消失→`missing_since`、座標移動門檻、低可信度不覆寫、轉乘合併審核（D-42、D-44）、差異與品質報告、TDX 轉接器、人工考證 YAML 格式；預設 dry-run。
- [x] `/settings/data/sources` 資料來源與授權頁（讀版控種子檔，D-41），設定頁加入連結。
- [x] 測試：Vitest 76 項（新增匯入純函式 35 項）、資料庫測試 26 項（新）、Playwright 48 項（新增 5 項）；CI 新增「資料庫 Migration 與測試」工作（PostGIS service container）。
- [x] 驗收：2-1、2-2、2-9、2-11、2-12 通過；2-3～2-8、2-10 以虛構路網通過，真實資料待 2B。詳見 [ACCEPTANCE_TESTS.md](./ACCEPTANCE_TESTS.md#phase-2a-驗收結果2026-12-14雲端容器實測)。

## Phase 2A 發現與注意事項
- 容器內 PostGIS 套件需要較新的 PostgreSQL 16 小版本，已升級容器內 PostgreSQL（16.15 → 16.16）；只影響拋棄式容器。新的雲端工作階段需重新 `apt-get install postgresql-16-postgis-3`（容器會被回收）。
- `package.json` 改為 `"type": "module"`，腳本以 Node 原生 TypeScript 執行（D-43）；`tsconfig.json` 開啟 `erasableSyntaxOnly`，不可使用 enum、參數屬性等語法。
- TDX 轉接器只依 Swagger 規格撰寫，**未對真實 API 驗證**。（2026-12-15 已確認 Node 內建 `fetch` 在雲端容器可直接連到 TDX，不需調整。）
- 新增 `rail` 表時必須在 migration 內自行啟用 RLS 並建立 SELECT policy（DATABASE §10.1）。
- 資料來源頁目前沒有登入保護（登入在 Phase 4）；內容只有公開的授權資訊。

## Phase 2B 臺鐵（data.gov.tw，2026-12-15）
使用者指示：「改成不用 TDX，先匯入臺鐵與林鐵」、「照計畫執行臺鐵匯入」。
- [x] 轉接器 `scripts/import/datagov/tra.mts`、CLI `datagov-fetch tra`／`datagov tra`、收錄範圍檔 `data/review/tra-scope.yaml`（D-48）。
- [x] 單元測試 13 項（虛構資料；含新路線停下、同里程停下、範圍檔重複）。
- [x] 真實資料 dry-run（容器內資料庫，已回復）：車站 242、路線 12、路段 244（全部有官方里程）；所有車站有座標；同名候選 0；收錄路線內 32 個站碼查不到車站資料（未建立）。
- [x] 冪等：同一交易內連續匯入兩次，第二次 0 新增 0 變更（驗證後回復）。
- [x] 修正 Phase 2A 既有問題：`apply.mts` 兩處在同一連線上並行查詢（pg 9 將移除），改為依序查詢。
- [x] 資料來源種子：data.gov.tw 顯名改為實際使用的資料集；TDX 標示暫不使用。
- [x] 使用者同意後 `--apply`（容器內資料庫）：新增 510 筆修訂；再跑 dry-run 為 0 新增 0 變更；品質報告（2-10）：臺鐵車站 242、缺座標 0、缺現行站址 0、路線 12、路段 244、缺里程 0、待審 0。
- [x] 抽查：12 條路線起訖站與迄站里程符合來源（例如西部幹線基隆—屏東 420.8 km、112 站；平溪線三貂嶺—菁桐 12.9 km、7 站）；車站代碼 `tra-<站碼>`（例如臺北 `tra-1000`）。
- [x] 林鐵：見下方「Phase 2B 阿里山林鐵」。
- [x] 高鐵：見下方「Phase 2B 台灣高鐵」。
- [x] 台北捷運：見下方「Phase 2B 台北捷運」。
- [x] 新北捷運與輕軌：見下方「Phase 2B 新北捷運、淡海輕軌、安坑輕軌」。
- [x] 桃園捷運：見下方「Phase 2B 桃園捷運」（試跑完成，待同意寫入）。
- [ ] 台中 → 高雄（D-50，逐系統）。
- [ ] 線型（Shape）匯入與路段切分（或移到 Phase 3）。
- ~~Supabase 套用 migration、以 API 實測 2-2~~ → 延到 Phase 3（D-18）。

重新產生（容器回收後）：`npm run db:local -- start` → `npm run db:reset` → `npm run import -- datagov-fetch tra` → `npm run import -- datagov tra [--apply]` → `npm run import -- datagov afr [--apply]`。

## Phase 2B 台灣高鐵（OSM＋官網，2026-12-15）
使用者指示：「處理高鐵與捷運」，並選擇：OSM 為主＋官方核對；高鐵先試做再逐系統；擷取檔放進版控標示 ODbL；里程先空白（D-50）。
- [x] 盤點：maps.mail.ru Overpass 鏡像可用；鐵道局高鐵 CSV、國土測繪中心圖層被擋（未繞過）；高鐵官網車站選單可讀。
- [x] 共用轉接器 `scripts/import/osm/osm.mts`、CLI `osm-fetch`／`osm`；擷取重試（鏡像常回 504）。
- [x] 範圍檔 `data/review/thsr-scope.yaml`、擷取檔 `data/sources/osm-thsr/`（ODbL，README 說明）。
- [x] 單元測試 10 項（虛構資料；另驗證版控中的高鐵範圍檔與擷取檔）。
- [x] 試跑：車站 12、路線 1、路段 11（無里程）；冪等通過；座標與臺鐵共站或相鄰車站相距 23～350 公尺。
- [x] 資料來源種子：OSM 條目更新、新增「台灣高鐵官網」。
- [x] 使用者同意後 `--apply`（容器內資料庫）：新增 25；再跑 dry-run 為 0 變更；品質報告：高鐵車站 12、缺座標 0、路線 1、路段 11、缺里程 11（D-50 先空白）、待審 0。

## Phase 2B 台北捷運（OSM＋官網，2026-12-15）
使用者指示：「寫入高鐵並做台北捷運」。
- [x] 官方依據：官網首頁車站選單（122 個官方代碼、109 站）；廣慈/奉天宮 2026-09-02 通車（官網公告）。
- [x] 轉接器擴充：範圍檔 `variants`（BR-14 分岔型態，中和新蘆線蘆洲端）與 `nameEn` 覆寫。
- [x] 範圍檔 `data/review/trtc-scope.yaml`、擷取檔 `data/sources/osm-trtc/`（ODbL）。
- [x] 試跑：車站 109、路線 7、站序 8 組、路段 117（無里程）；冪等通過（第二次 0 新增 0 變更）。
- [x] 座標核對：與臺北市政府捷運出入口座標相距 ≤ 99 公尺（中位數 36 公尺）。
- [x] 單元測試：OSM 轉接器 14 項（新增分岔型態、英文名覆寫、台北捷運範圍檔）。
- [x] 資料來源種子：新增「台北捷運官網」。
- [x] 使用者同意後 `--apply`（容器內資料庫）：新增 241；再跑 dry-run 為 0 變更；品質報告：台北捷運車站 109、缺座標 0、路線 7、路段 117、缺里程 117（D-50 先空白）、待審 0。

## Phase 2B 新北捷運、淡海輕軌、安坑輕軌（OSM＋官網，2026-12-15）
使用者指示：「寫入台北捷運並做新北捷運」。
- [x] 官方依據：新北捷運官網四條路線的車站一覽表（49 站）；首頁四線皆「全線正常運作」；淡海輕軌營運路線圖（濱海沙崙分岔）。
- [x] 三鶯線確認已營運，暫歸 `ntmc`（與環狀線同系統）。
- [x] 範圍檔 `data/review/ntmc-scope.yaml`、`ntdlrt-scope.yaml`、`ntalrt-scope.yaml`；擷取檔 `data/sources/osm-ntmc/`、`osm-ntdlrt/`、`osm-ntalrt/`（ODbL）。
- [x] 試跑：ntmc 新增 54、ntdlrt 新增 30、ntalrt 新增 19；三者冪等通過。
- [x] 座標核對：與台北捷運、臺鐵共站車站相距 20～339 公尺。
- [x] 單元測試：OSM 轉接器 18 項。
- [x] 資料來源種子：新增「新北捷運官網」。
- [x] 使用者同意後 `--apply`（容器內資料庫，三鶯線歸 `ntmc` 一併確認）：新增 54／30／19；再跑 dry-run 皆 0 變更；品質報告：ntmc 車站 26、路線 2、路段 24；ntdlrt 車站 14、路線 1、路段 13；ntalrt 車站 9、路線 1、路段 8；缺座標 0、待審 0；路段皆缺里程（D-50 先空白）。

## Phase 2B 桃園捷運（OSM＋官網，2026-12-15）
使用者指示：「寫入新北捷運與輕軌並做桃園捷運」。
- [x] 官方依據：官網「車站資訊」選單 A1–A22（22 站）；A23、綠線未列入，不收。
- [x] 範圍檔 `data/review/tymc-scope.yaml`、擷取檔 `data/sources/osm-tymc/`（ODbL）。
- [x] 試跑：新增 45（車站 22、路線 1、路段 21，無里程）；冪等通過。
- [x] 座標核對：與其他系統共站車站相距 100～417 公尺。
- [x] 單元測試：OSM 轉接器 19 項。
- [x] 資料來源種子：新增「桃園捷運官網」。
- [ ] **使用者同意後 `--apply`**。

## Phase 2B 阿里山林鐵（data.gov.tw，2026-12-15）
使用者指示：「再試一次林鐵」（仍失敗）→ 使用者以瀏覽器下載兩個資料集貼到對話 →「照建議做法匯入林鐵」。
- [x] 原始檔例外放入版控 `data/sources/datagov-afr/`（manifest 含 sha256、README 說明來源）（D-49）。
- [x] 轉接器 `scripts/import/datagov/afr.mts`、CLI `datagov afr`、收錄範圍檔 `data/review/afr-scope.yaml`（路線名稱附官網佐證）。
- [x] 單元測試 14 項（虛構資料；含新 LineID 停下、收錄路線經過排除站停下、站序重複、範圍檔重複；另驗證版控中的真實範圍檔與原始檔可解析）。
- [x] 真實資料 dry-run：車站 20、路線 2（神木線 阿里山→神木、沼平線 阿里山→沼平）、路段 2（無里程）；同名候選 0；冪等（第二次 0 新增 0 變更）。
- [x] 資料來源種子：data.gov.tw 顯名加入林鐵兩個資料集。
- [x] 使用者同意後 `--apply`（容器內資料庫）：新增 26 筆修訂；再跑 dry-run 為 0 新增 0 變更；品質報告：林鐵車站 20、缺座標 0、缺現行站址 0、路線 2、路段 2、缺里程 2（來源無里程）、待審 0。
- [x] 本線站序（使用者指示「補林鐵本線站序」）：官網本線頁以雲端瀏覽器開啟會被網站防火牆擋下（未嘗試繞過），改用稍早以一般方式取得的同頁原始碼（時刻表）＋官網票價資訊頁（票價矩陣）整理 16 站；寫入範圍檔 `curatedLines`，交叉檢查開放資料 LineID 1 通過；單元測試增至 18 項；dry-run 新增 17 筆（路線 1、站序 1、路段 15，無里程）、冪等通過。
- [x] 站名以開放資料為準（使用者確認）：鹿滿、木屐寮。
- [x] 祝山線（使用者指示「想辦法建立祝山線」）：依官網支線頁與阿里山、沼平、對高岳、祝山車站頁整理 4 站，里程依車站頁「距阿里山車站」；範圍檔 `curatedLines` 新增選填 `km`；單元測試增至 20 項；dry-run（本線＋祝山線）新增 21、變更 1（阿里山—沼平路段補上 1.3 km）、冪等通過；20 座林鐵車站全部掛上路線。
- [x] 本線里程（使用者指示「補林鐵本線里程」）：官網各車站頁「里程」欄，嘉義 0 → 阿里山 71.6 km；dry-run 變更 16（路段 15 補上長度、站序 1 筆依 D-42 待審）、冪等通過。神木線不補（車站頁里程是本線系統里程，不推算）。
- [x] 使用者同意後 `--apply` 本線里程：變更 16、待審 1（站序修訂，依 D-42）；再跑 dry-run 為 0 變更；品質報告：林鐵路段 19、缺里程 1（神木線）、待審修訂 1；本線合計 71.60 km。
- [x] 使用者同意後 `--apply`（本線＋祝山線，容器內資料庫）：新增 21、變更 1；再跑 dry-run 為 0 變更；品質報告：林鐵車站 20、缺座標 0、路線 4、路段 19、缺里程 16（本線 15 段、神木線 1 段，官方無里程）、待審 0。
- [ ] 使用者確認：第一分道、第二分道是否為可造訪的車站（目前不收錄）。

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
| B-1 | ~~TDX API 金鑰~~ | — | **2026-12-15 使用者決定不用 TDX（D-48）**，不再需要 |
| B-2 | ~~TDX 方案頁與授權條款頁無法讀取~~ | — | 同上，日後若改用 TDX 再處理 |
| B-3 | Supabase 專案 | **Phase 3** | 2026-12-15 定案 Free（D-18、D-46）；2B 不需要。Phase 3 前由使用者本人建立，並決定套用方式（雲端環境無法直連資料庫，D-47） |
| B-4 | 文資開放資料下載被截斷、geo 端點 HTTP 500 | Phase 2 | 重試或改用其他端點／人工查詢 |
| B-5 | 台糖景點列表第 2、3 頁、國家文化資產網查詢需 JS | Phase 2 | 以 Playwright 擷取或人工整理 |
| B-6 | ~~觀光鐵道收錄範圍未定義~~ | — | **2026-12-14 使用者決定先不收錄**；日後要收錄時再提供清單 |
| B-7 | ~~林鐵資料（data.moa.gov.tw）在雲端環境下載時連線被切斷~~ | — | **2026-12-15 使用者以瀏覽器下載後提供**，放入版控（D-49）；之後更新資料同樣由使用者提供 |
| B-10 | ~~林鐵本線、祝山線站序不完整（開放資料為 2021 年版）~~ | — | 2026-12-15 已依官網整理並在使用者同意後寫入；第一分道、第二分道仍待確認 |
| B-8 | ~~OSM（Geofabrik、Overpass）在雲端環境連線被重置~~ | — | **2026-12-15 改用 maps.mail.ru 的 Overpass 鏡像**（D-50），擷取檔放進版控；鏡像常回 504，擷取程式會重試 |
| B-9 | 「南方小站」（5998）是否為可一般造訪的車站 | Phase 2B | 使用者確認；目前隨潮州基地側線不收錄 |

## 待使用者確認的決策（摘要，詳見 [DECISIONS.md](./DECISIONS.md)）
- ~~Phase 1 前~~：D-16 已實測決定（TS 6.0）；D-23 已同意；D-24 不做。
- ~~Phase 3 前~~：D-34 已決定採用方案 A 並完成實作。
- **人工驗收**：1-9 安全區域需 iPhone 實機目視。
- ~~Phase 2 前~~：D-25 已採用暫定劃分；B-6 先不收錄；D-17 延到 Phase 4 前。
- **Phase 2B 中**：D-44 匯入門檻；B-9 南方小站。D-18 已定案 Free。
- **Phase 3 前**：D-13 底圖；建立 Supabase 專案與套用方式（D-18、D-47）。
- **Phase 4 前**：D-14 環狀線乘車、D-17 備份存放、D-20 登入方式；假設 A-07～A-10 的業務規則。
- **Phase 5 前**：D-07 照片儲存（依 D-46 只在免費選項中選）；貓咪假設 A-14～A-16。
- **未來**：D-31 AI 貓咪辨識的啟用方式。

## 下一步
1. 使用者：同意是否寫入桃園捷運；確認第一分道、第二分道與 B-9 南方小站；審閱 PR #5。
   - 人工驗收：1-9 安全區域需 iPhone 實機目視；字型改為裝置內建黑體後，也請在 iPhone 與電腦上看一次中文顯示。
2. 不得自行進入 Phase 3。

## 變更紀錄
| 日期 | 階段 | 摘要 |
|---|---|---|
| 2026-12-14 | Phase 0 | 建立全部規格文件、資料來源與參考產品研究、技術選型、ERD、業務規則與驗收標準 |
| 2026-12-14 | Phase 0 追加 | 整合鐵道貓咪圖鑑：6 張新表（cats、cat_encounters、cat_encounter_participants、cat_station_associations、cat_favorites、cat_merges）＋取號計數器、BR-100～112、4 條路由、UI／設計／安全／路線圖／驗收更新、D-27～D-33 |
| 2026-12-14 | Phase 1 | Next.js 16.5 骨架、Design Tokens、shadcn 元件、響應式導覽、頁面殼、Vitest／Playwright／axe、CI 與 gitleaks；D-16、D-23、D-24 定案，新增 D-34～D-39 |
| 2026-12-14 | Phase 1 追加 | PR #1 合併後，依使用者決定實作 D-34 方案 A：移除 Noto Sans TC 網頁字型，介面中文用裝置內建黑體；首屏字型 490KB → 約 47KB；新增字型預算 E2E 測試（驗收 1-11） |
| 2026-12-14 | Phase 2A | 容器內 PostGIS、`rail`／`ops` Migration 與 RLS、系統種子、冪等匯入程式（TDX 轉接器、人工考證、轉乘合併審核、報告）、資料來源頁、資料庫 CI；D-17／D-18／D-25 更新，新增 D-40～D-45 |
| 2026-12-15 | Phase 2B 臺鐵 | 使用者決定不用 TDX（D-48）；data.gov.tw 臺鐵轉接器與收錄範圍檔、單元測試 13 項；真實資料 dry-run 與冪等驗證；修正 `apply.mts` 並行查詢；林鐵與 OSM 下載受阻（B-7、B-8） |
| 2026-12-15 | Phase 2B 高鐵（OSM） | 使用者決定 D-50：OSM 經可用鏡像＋官方核對、逐系統、擷取檔進版控、里程先空白；共用 OSM 轉接器；高鐵 12 站試跑與冪等通過；使用者同意後寫入容器內資料庫 |
| 2026-12-15 | Phase 2B 台北捷運（OSM） | 依官網車站選單建立 109 站、7 條路線（中和新蘆線蘆洲端以 variant 表示）；OSM 轉接器新增 `variants` 與 `nameEn` 覆寫；座標以臺北市政府出入口座標核對；試跑與冪等通過，待使用者同意寫入 |
| 2026-12-15 | Phase 2B 新北捷運與輕軌（OSM） | 台北捷運使用者同意後寫入；依新北捷運官網建立環狀線、三鶯線（`ntmc`）、淡海輕軌（濱海沙崙分岔）、安坑輕軌，共 49 站；試跑與冪等通過，待使用者同意寫入 |
| 2026-12-15 | Phase 2B 桃園捷運（OSM） | 新北捷運、淡海輕軌、安坑輕軌使用者同意後寫入；依桃園捷運官網建立機場捷運 A1–A22（A23、綠線未列入不收）；試跑與冪等通過，待使用者同意寫入 |
| 2026-12-15 | Phase 2B 林鐵本線里程 | 依官網各車站頁「里程」欄補上本線 15 段長度；dry-run 變更 16、冪等通過；使用者同意後寫入容器內資料庫 |
| 2026-12-15 | Phase 2B 林鐵祝山線 | 依官網支線頁與車站頁整理祝山線 4 站並附官方距離；站名以開放資料為準（使用者確認）；dry-run 新增 21、變更 1、冪等通過；使用者同意後寫入容器內資料庫 |
| 2026-12-15 | Phase 2B 林鐵本線 | 依官網時刻表與票價表整理本線 16 站（`curatedLines`，交叉檢查開放資料）；dry-run 新增 17 筆、冪等通過，待使用者審核寫入；發現兩處站名差異 |
| 2026-12-15 | Phase 2B 林鐵 | 使用者提供林鐵兩個資料集（B-7 解決）；原始檔例外放入版控（D-49）；林鐵轉接器、收錄範圍檔、單元測試 14 項；真實資料 dry-run 與冪等驗證（車站 20、路線 2、路段 2）；使用者同意後寫入容器內資料庫 |
| 2026-12-15 | Phase 2A 合併、2B 準備 | PR #2、#3 合併；CI 修正 PostGIS 預裝問題；確認雲端環境無法直連資料庫；新增 D-46 零付費原則、D-47 2B 執行方式；D-18 定案 Free 並延到 Phase 3；D-07、D-17 依 D-46 調整；雲端環境設定腳本 |
