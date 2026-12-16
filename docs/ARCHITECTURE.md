# 系統架構（ARCHITECTURE）

> 狀態：Phase 0 推薦方案，**Phase 1 已依此建立專案**。下表「最新版」為 2026-12-14 查詢 npm registry 的 `latest` 標籤；實際安裝版本見 §2.1 與 `package-lock.json`。
> 決策紀錄見 [DECISIONS.md](./DECISIONS.md)。

---

## 1. 架構原則
1. **單體優先**：一個 Next.js 應用 + 一個 Supabase 專案。不使用微服務、訊息佇列、獨立後端伺服器。
2. **資料庫即業務規則的守門員**：權限（RLS）、完整性（FK、CHECK）、統計（SQL 函式）放在 PostgreSQL，前端不重複計算總數。
3. **可攜性**：標準 PostgreSQL + PostGIS、標準 S3 相容物件儲存，避免專有功能鎖定。
4. **零付費原則**（D-46）：只用免費方案；需綁卡或可能扣款的服務一律先取得使用者明確同意。
5. **分層清楚**：UI／業務邏輯（domain）／資料存取（data）分離。

---

## 2. 技術選型

| 層 | 技術 | 2026-12-14 最新版 | 授權 | 選擇理由 |
|---|---|---|---|---|
| 框架 | Next.js（App Router） | 16.5.1（16.x 為 Active LTS） | MIT | SSR + Server Actions，Vercel 原生支援；單一 repo 包含前後端 |
| UI 函式庫 | React | 19.3.1 | MIT | Next.js 16 搭配 |
| 語言 | TypeScript（strict） | 7.0.2（另有 6.x） | Apache-2.0 | 型別安全；**Phase 1 實測 7.x 與 ESLint 工具鏈不相容，鎖定 6.0.x**（D-16） |
| 樣式 | Tailwind CSS | 4.3.5 | MIT | Design Tokens 以 `@theme` CSS 變數實作 |
| 元件 | shadcn/ui（複製原始碼，非套件） | — | MIT | 官方已支援 Tailwind v4 + React 19；元件可自行修改 |
| 圖示 | lucide-react | 1.91.0 | ISC | 線條風格一致 |
| 地圖 | MapLibre GL JS | 6.22.0 | BSD-3-Clause | 開源向量地圖，無使用費、無金鑰 |
| 圖磚 | PMTiles（自託管）或 OpenFreeMap | pmtiles 4.5.0 | BSD-3-Clause | 免金鑰；D-13 待 Phase 3 確認 |
| 驗證 | Zod | 4.6.7 | MIT | 表單、Server Action、匯入資料驗證共用 schema |
| 資料庫 | Supabase PostgreSQL + PostGIS | — | — | 託管 PG、RLS、Auth、Storage 整合 |
| Supabase 用戶端 | @supabase/supabase-js、@supabase/ssr | 2.120.0、0.12.7 | MIT | supabase-js 要求 Node ≥ 22（雲端環境為 Node 22 ✓） |
| Supabase CLI | supabase | 3.6.0 | MIT | Migration 版本化、本機開發、型別產生 |
| 圖表 | Recharts | 3.11.3 | MIT | 統計圖表 |
| 單元測試 | Vitest | 5.1.2 | MIT | 要求 Node ^22.12 |
| E2E 測試 | Playwright | 1.66.0 | Apache-2.0 | 雲端環境已預裝 Chromium |
| PWA | Serwist（@serwist/next） | 9.6.0 | MIT | Phase 7 評估；需確認與 Next.js 16 相容 |
| 部署 | Vercel（Hobby） | — | — | Next.js 原生；Hobby 限個人非商業用途。上線步驟見 [DEPLOYMENT.md](./DEPLOYMENT.md) |
| 本機 Supabase（開發與 E2E） | Supabase CLI（devDependency `supabase`） | 3.6.0 | MIT | 容器與 CI 以 Docker 啟動完整 Supabase（含 Auth、Mailpit），E2E 以真實驗證碼登入（D-61） |
| 照片 | Supabase Storage（私有 bucket） | — | — | 與 RLS 同一套權限；R2 為容量成長時的替代（D-07） |

### 2.1 Phase 1 實際安裝版本（2026-12-14，`npm ci` 驗證）

| 套件 | 版本 | 備註 |
|---|---|---|
| Node.js／npm | 22.23.5／10.9.9 | `package.json` `engines.node >= 22`；CI 使用 Node 22 |
| next、react | 16.5.1、19.3.1 | 範本預設開啟 Cache Components（D-38） |
| typescript | 6.0.3（`~6.0.0`） | D-16 |
| tailwindcss、@tailwindcss/turbopack | 4.3.3 | create-next-app 16.5.1 範本鎖定版本 |
| shadcn（CLI 與 `shadcn/tailwind.css`）、radix-ui | 4.24.1、1.8.4 | 「nova」預設 + Radix；元件原始碼在 `src/components/ui/`（D-39） |
| cn | 0.5.2 | shadcn 維護的類別合併工具（MIT），取代 clsx + tailwind-merge |
| lucide-react、sonner、tw-animate-css | 1.91.0、2.0.8、1.4.0 | |
| eslint、eslint-config-next | 10.17.0、16.5.1 | |
| prettier、prettier-plugin-tailwindcss | 3.10.3、0.8.1 | 文件（`*.md`）不交給 Prettier |
| vitest | 5.1.2 | |
| @playwright/test、playwright-core | 1.63.0（鎖定） | 對應雲端環境預裝的 Chromium；`@axe-core/playwright` 會自動拉入較新的 playwright-core，需明確鎖定以免型別衝突 |
| @axe-core/playwright | 4.14.1 | |

已驗證相容：Next 16.5 × TypeScript 6.0 × ESLint 10、Tailwind 4.3 × shadcn/ui 4.24、Vitest 5 × Node 22.23。
已移除：`next-themes`（不做暗色模式，D-24）。

**Phase 2A 新增（2026-12-14）**

| 套件 | 版本 | 用途 |
|---|---|---|
| zod | 4.6.7 | 種子檔、正規化快照、TDX 回應、人工考證檔的驗證（網站與腳本共用） |
| pg、@types/pg（dev） | 8.23.1 | 匯入腳本與資料庫測試連線（只在 `scripts/`、`tests/db/`，網站程式不使用） |
| yaml（dev） | 2.9.1 | 人工考證檔與合併審核檔 |
| PostgreSQL／PostGIS（容器內 apt，非 npm） | 16.16／3.4.2 | 拋棄式開發資料庫（D-40）；CI 用 `postgis/postgis:16-3.4` |

`package.json` 加上 `"type": "module"`，腳本以 Node 原生 TypeScript 執行（D-43）。

---

## 3. 系統架構圖

```mermaid
flowchart LR
    subgraph Client["使用者裝置（手機／桌面瀏覽器、PWA）"]
        UI[Next.js 前端<br/>React 元件 + MapLibre]
    end

    subgraph Vercel["Vercel（Hobby）"]
        RSC[Server Components<br/>Server Actions<br/>Route Handlers]
    end

    subgraph Supabase["Supabase 專案"]
        AUTH[Auth<br/>Email 登入]
        PG[(PostgreSQL + PostGIS<br/>rail / journal / ops)]
        ST[(Storage<br/>私有 bucket)]
    end

    TILES[(向量圖磚<br/>PMTiles 或 OpenFreeMap)]

    subgraph Import["主資料匯入（離線腳本）"]
        SCRIPT[Node.js 匯入腳本<br/>Claude Code 雲端 / GitHub Actions]
    end

    TDX[[TDX 運輸資料流通服務]]
    GOV[[政府資料開放平台]]
    OSM[[OpenStreetMap]]
    MANUAL[[人工考證資料<br/>文資網、業者官網]]

    UI -- HTTPS --> RSC
    UI -- 取圖磚 --> TILES
    UI -- 簽名網址取照片 --> ST
    RSC -- 使用者 JWT（受 RLS） --> PG
    RSC -- Session --> AUTH
    RSC -- 簽發上傳／讀取網址 --> ST
    SCRIPT -- service role --> PG
    TDX --> SCRIPT
    GOV --> SCRIPT
    OSM --> SCRIPT
    MANUAL --> SCRIPT
```

---

## 4. 分層與模組劃分

### 4.1 目錄結構（Phase 1 建立）
```
taiwan-railway-journey/
├─ src/
│  ├─ app/                    # 路由（見 ROUTES.md），只做組裝與資料取得
│  │  ├─ (public)/login/ …
│  │  ├─ (app)/map/ …
│  │  └─ api/ …
│  ├─ components/
│  │  ├─ ui/                  # shadcn/ui 基礎元件（已依 D-39 調整尺寸與圓角）
│  │  ├─ layout/              # AppShell、BottomNav、SideNav、UserMenu、Page、PageHeader
│  │  ├─ states/              # EmptyState、ErrorState、PageSkeleton
│  │  ├─ station/             # StationStatusBadge／Icon
│  │  └─ memory/              # 回憶模式元件（TicketCard、StampSvg…，Phase 5 起）
│  ├─ features/               # 依功能分模組（UI + hooks），不直接呼叫資料庫
│  │  ├─ map/ lines/ stations/ trips/ life/ cats/ passport/ wishlist/ footprints/ account/
│  ├─ domain/                 # 純業務邏輯（無框架依賴，可單元測試）
│  │  ├─ station-status.ts    # BR-04
│  │  ├─ perspective.ts       # BR-51
│  │  ├─ ride-path.ts         # BR-11 路徑展開
│  │  ├─ completion.ts        # BR-12、BR-34
│  │  ├─ date-precision.ts    # BR-61
│  │  ├─ cat-stats.ts         # BR-101、BR-109
│  │  ├─ cat-merge.ts         # BR-104 合併／復原 snapshot 計算
│  │  └─ cat-match.ts         # CatMatchSuggester 介面＋規則式實作（不含 AI，D-31）
│  ├─ data/                   # 資料存取層：唯一可呼叫 Supabase 的地方
│  │  ├─ supabase/            # server / browser client 建立
│  │  ├─ rail/ journal/       # 查詢與寫入函式，回傳型別化結果
│  │  └─ schemas/             # Zod schema（表單與 Server Action 共用）
│  └─ lib/                    # 共用工具：utils.ts（cn）、navigation.ts（五大導覽設定）…
│     （Design Tokens 與 Tailwind 入口在 src/app/globals.css）
├─ supabase/
│  ├─ migrations/             # 版本化 SQL（Phase 2A 起：rail、ops）
│  └─ seed/system/            # 資料來源、業者、系統（JSON，可進版控；npm run db:seed）
├─ scripts/
│  ├─ check-tokens.mjs        # 禁止元件硬編碼色碼（驗收 1-2）
│  ├─ db/                     # 拋棄式本機資料庫、bootstrap 角色、reset、seed（D-40）
│  └─ import/                 # 主資料匯入：model（正規化快照）、apply（冪等寫入）、review（轉乘合併）、
│                             #   report（差異與品質報告）、tdx/（TDX 轉接器）、manual（人工考證）、cli
├─ data/
│  ├─ manual/                 # 人工考證 YAML（進版控）
│  ├─ review/                 # 轉乘合併審核檔（進版控）
│  └─ raw/、reports/          # API 原始回應、匯入報告（不進版控）
├─ tests/
│  ├─ unit/                   # Vitest（Design Token、導覽設定、匯入純函式、domain/）
│  ├─ db/                     # 資料庫測試（權限、約束、冪等匯入；npm run test:db）
│  ├─ fixtures/               # 明確標示的虛構測試路網（只用於測試）
│  └─ e2e/                    # Playwright + axe
├─ .github/workflows/ci.yml   # CI：格式、lint、型別、Token、單元、建置、E2E、gitleaks
└─ docs/                      # 本規格文件
```

### 4.2 依賴方向
```mermaid
flowchart TD
    app[app 路由] --> features
    app --> data
    features --> components
    features --> domain
    features -.只透過 Server Actions.-> data
    data --> domain
    data --> supabase[(Supabase)]
    domain --> nothing[不依賴任何框架]
```
規則：
- `components/` 不知道資料來源；`domain/` 不 import React、Next.js、Supabase。
- 只有 `data/` 可以建立 Supabase client；`service role` client 只存在 `scripts/` 與伺服器專用模組（檔案標註 `import "server-only"`）。
- 統計以資料庫函式為主，`domain/` 中的對應函式用於單元測試對照與即時樂觀更新。

### 4.3 資料取得策略
- 讀取：Server Components 直接透過 `data/` 查詢（使用者 JWT，RLS 生效）。
- 寫入：Server Actions → Zod 驗證 → 成員檢查 → `data/` 寫入 → `revalidatePath`／`revalidateTag`。
- 地圖 GeoJSON：鐵道主資料變動頻率低，Route Handler 回傳並設定快取標頭（只含主資料，不含私人狀態）；私人狀態另以小型 JSON（station_id → status）疊加。
- **Phase 3A 實際做法（D-53、D-56）**：`npm run export:rail` 從容器資料庫匯出 `src/data/rail/generated/rail-network.json`（進版控）→ `src/data/rail/network.ts` 以 zod 驗證並建立索引 → 路線頁、車站頁在建置時靜態產生（548 站、33 條路線）；地圖頁把精簡後的車站與路線資料交給瀏覽器，搜尋與附近車站在瀏覽器計算。沒有 API 路由、沒有資料庫連線。Phase 4 只替換 `data/rail/network.ts` 的讀取來源。
- **MapLibre**：只在 `/map` 以 `next/dynamic`（`ssr: false`）載入；worker 由 `scripts/copy-maplibre-worker.mjs` 在 `predev`／`prebuild` 複製到 `public/vendor/`（D-58）。

---

## 5. 環境與部署

| 環境 | 用途 | 資料 |
|---|---|---|
| 本機（Claude Code 雲端容器） | 開發、單元測試、資料庫測試、E2E | 容器內拋棄式 PostgreSQL 16 + PostGIS（D-40）；僅虛構測試資料 |
| Preview | Vercel 預覽部署（PR） | 連接測試用 Supabase 專案，不接正式資料 |
| Production | 正式使用 | 正式 Supabase 專案 |

- 部署需使用者確認（Phase 7）；Phase 0–6 不進行公開部署。
- 雲端容器的 Docker（Supabase CLI 本機堆疊需要）：Phase 1 檢查結果為 **Docker 用戶端 29.9.3 已安裝，但 daemon 未啟動**。Phase 2A 依使用者選擇改用容器內 PostgreSQL（D-40），未啟動 Docker；雲端容器無法直連資料庫（D-47），Supabase 專案延到 Phase 3 由使用者建立（D-18）。

---

## 6. 地圖與圖磚方案

| 方案 | 費用 | 金鑰 | 條款重點（2026-12-14 讀取） | 風險 |
|---|---|---|---|---|
| **OpenFreeMap 公共實例** | $0 | 不需 | 免費、無瀏覽量或請求數上限、可商用；署名「OpenFreeMap © OpenMapTiles Data from OpenStreetMap」（MapLibre 自動顯示）；離線下載每次 ≤ 3,000 張、≤ 50 MB、≤ 4 並行（https://openfreemap.org/tos/ ，2026-11-24 更新） | 不保證 SLA |
| **自託管 Protomaps PMTiles** | 儲存費（台灣範圍檔案放 R2 等，可能在免費額度內） | 不需 | 可用 `pmtiles extract --bbox` 切出台灣、`--maxzoom` 控制大小；圖磚為 ODbL Produced Work，須署名 OSM | 需自行產生與更新底圖檔、準備字型檔 |
| MapTiler Free | $0 | **需要**（前端暴露） | 限測試、個人或非商業用途；Sessions 5k／月、API requests 100k／月，超量暫停到下月；須顯示 MapTiler logo | 額度與金鑰管理 |

推薦：Phase 3 先用 **OpenFreeMap**（免金鑰、條款允許），正式上線前評估改為**自託管 PMTiles** 以消除對公益服務的依賴。最終由 D-13 決定。鐵道圖層一律使用自己的資料（GeoJSON），不依賴底圖中的鐵道。繁體中文標籤顯示需於 Phase 3 實測。**3A 實測**：positron 樣式改用 `name:zh-Hant` 標籤、中文字形由瀏覽器字型繪製，顯示正常（D-13、D-58）。

---

## 7. 成本估算

**假設**（記錄於 DECISIONS.md A-06）：2 位使用者；每年新增約 2,000 張照片，壓縮後平均約 1.5 MB（約 3 GB／年）；資料庫（不含照片）10 年內 < 500 MB；流量為個人使用等級。價格為 2026-12-14 官方頁面讀取，可能變動。

| 服務 | 免費方案額度（官方頁面） | 本專案預估 | 月費 |
|---|---|---|---|
| Supabase Free | DB 500 MB、Storage 1 GB、Egress 5 GB、50,000 MAU、最多 2 個 active 專案；**閒置 1 週會暫停**；**無自動備份**；圖片轉換不含 | DB 足夠；**照片約 4 個月即超過 1 GB** | $0 |
| Supabase Pro | 起價 $25／月：8 GB disk、100 GB Storage、250 GB Egress、每日備份保留 7 天 | 照片 10 年內足夠 | $25 |
| Vercel Hobby | 100 GB 傳輸、1M 函式呼叫等；**僅限個人或非商業用途**（服務條款）；超量可能被暫停 | 足夠 | $0 |
| Cloudflare R2 | 10 GB-month Standard 儲存、Class A 1M、Class B 10M、**egress 免費** | 約 3 年內在免費額度 | $0 起；超出 $0.0185／GB-month |

### 建議組合
| 組合 | 月費 | 適用 |
|---|---|---|
| A：Supabase Free + Vercel Hobby + 照片放 R2 | 約 $0（照片 > 10 GB 後每 GB 約 $0.02） | **推薦起步**，但需自建備份並處理專案暫停 |
| ~~B：Supabase Pro + Vercel Hobby~~ | 約 $25 | 依 D-46 不採用；僅在使用者主動要求時評估 |
| ~~C：A 起步，需求上升時升級 B~~ | $0 → $25 | 依 D-46 不採用 |

> **2026-12-15 依 D-46**：只採組合 A 的免費做法。Cloudflare R2 若需綁定付款方式或可能超量扣款，必須先取得使用者明確同意；照片儲存的免費選項見 D-07。
>
> 照片儲存選擇（Supabase Storage vs R2）影響權限實作：Supabase Storage 可直接用 Storage RLS；R2 需由伺服器簽發 S3 預簽網址並自行檢查成員資格。若選 A，D-07 應改為 R2。此為**待使用者確認**事項。

### 維護風險
| 風險 | 說明 | 緩解 |
|---|---|---|
| Supabase Free 暫停 | 閒置 1 週暫停（如何計算閒置、恢復流程官方頁面未詳述） | 定期使用；或排程輕量查詢（需確認是否符合條款）；依 D-46 不以升級 Pro 為預設解法 |
| 無自動備份 | Free 方案無備份 | 每週 `pg_dump` 至私有儲存（D-17） |
| 供應商價格變動 | 免費額度可能調整 | 架構保持可攜（標準 PG、S3 相容） |
| 套件大版本升級 | Next.js 約每年一個大版本 | 只用 LTS，依官方支援政策升級 |
| TDX 介接變動 | API 版本或授權調整 | 原始快照保存、匯入程序版本化 |

---

## 8. 測試策略
| 層級 | 工具 | 範圍 |
|---|---|---|
| 單元 | Vitest | `domain/` 全部業務規則（以 BR 編號命名測試） |
| 資料庫 | Vitest + 拋棄式 PostgreSQL（`npm run test:db`） | 權限與 RLS、約束、匯入冪等性；Phase 4 起加 SQL 統計函式 |
| 元件 | Vitest + Testing Library | 關鍵元件狀態 |
| E2E | Playwright（`--trace off`） | 快速解鎖、乘車、旅行、權限阻擋 |
| 無障礙 | @axe-core/playwright | 每個主要頁面 |

CI：GitHub Actions（`.github/workflows/ci.yml`），Phase 1 起於每次推送與 PR 執行：Prettier 格式檢查 → ESLint → typecheck → 色碼 Token 檢查 → Vitest → `next build` → Playwright E2E 與 axe（`--trace off`），另以 gitleaks 掃描整個 Git 歷史是否含機密。Phase 2A 起另有「資料庫」工作：在 PostGIS service container 連續兩次 `db:reset` 後執行 `test:db`。E2E 提前於 Phase 1 加入（原訂 Phase 3），因為導覽與無障礙驗收需要真瀏覽器。
- 執行額度：本 repo 目前為 **公開** repo，GitHub 對公開 repo 的標準 runner 不計費。若改為私人 repo，會改用帳號的每月免費分鐘數（以 GitHub 官方方案頁為準）。
- 本機執行：`npm test`（單元）、`npm run test:e2e`（建置後跑 E2E）。

---

## 9. 鐵道貓咪圖鑑模組
> 規格見 [modules/RAILWAY_CATS.md](./modules/RAILWAY_CATS.md)。

- 屬 `journal` schema 的一般私人資料模組，沿用共享空間、參與者、RLS、媒體系統與統計函式模式，**不新增任何外部服務**。
- 合併與復原為單一交易的 Server Action；snapshot 計算放在 `domain/cat-merge.ts`，可單元測試。
- 地圖貓咪圖層與車站狀態相同做法：主資料 GeoJSON 不變，另以私人 JSON（`station_id → 貓咪數`）疊加。
- **AI 擴充預留**：`domain/cat-match.ts` 定義
  ```ts
  interface CatMatchSuggester {
    suggest(input: { encounterMediaIds: string[]; coatColors: string[]; stationId?: string }): Promise<{ catId: string; score: number; reasons: string[] }[]>;
  }
  ```
  Phase 5 只提供規則式實作（毛色重疊＋同站或鄰近車站相遇），不呼叫任何 AI 服務；未來若替換為 AI 實作，介面不變，結果仍只作為建議。
