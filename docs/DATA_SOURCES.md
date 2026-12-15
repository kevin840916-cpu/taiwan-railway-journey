# 鐵道資料來源研究（DATA_SOURCES）

> **研究日期：2026-12-14**（Phase 0，於 Claude Code 雲端環境以 HTTP 擷取官方頁面與 API 規格）。
> 原則：只記錄實際讀到的內容並附網址；讀不到的明確標示「未確認」。**本文件不含任何正式車站總數、座標、站序或線型**；業者或第三方自述的數字只作為 Phase 2 匯入後交叉比對的參考，不作為分母。
> 匯入資料的資料表見 [DATABASE.md §5](./DATABASE.md#5-資料維護ops)。

---

## 1. 結論摘要

| 結論 | 說明 |
|---|---|
| ~~TDX 是現行路網的主要來源~~ | 臺鐵、高鐵、各捷運與輕軌、阿里山林鐵都有車站、站序、線型 API，含 WGS84 座標與累積里程。需註冊會員取得 API 金鑰。**2026-12-15 使用者決定不用 TDX（D-48）**。 |
| **2026-12-15 起：不需金鑰的開放資料為主（D-48）** | 臺鐵用 data.gov.tw（已實作並以真實資料試跑）；阿里山林鐵用 data.gov.tw（雲端下載受阻，改由使用者下載提供，D-49）；高鐵、捷運、輕軌用 OSM（經 maps.mail.ru 的 Overpass 鏡像）＋官方核對站名與站序（D-50），高鐵已試做。 |
| 政府資料開放平台可作交叉比對 | 臺鐵車站、臺鐵里程、林鐵車站等資料集，授權為政府資料開放授權條款第 1 版（需顯名）。 |
| 糖業鐵道沒有開放車站資料 | 台糖網站只有觀光五分車景點說明，無座標、無資料集 → 人工考證（可信度 C）。 |
| 歷史車站沒有單一來源 | TDX 規格無「廢站」欄位；文化部文資開放資料有車站類文化資產（含經緯度），OSM 有 `historic=railway_station` 等標籤 → 多來源人工考證。 |
| 觀光鐵道需要先定義範圍 | 臺鐵觀光列車多行駛既有路線（不新增車站）；獨立觀光鐵道的官方資料來源尚未找到。 |
| Phase 2 阻礙 | ~~需使用者註冊 TDX 會員並提供 API 金鑰~~（D-48 不再需要）；林鐵由使用者下載提供（D-49）；OSM 改經可用鏡像擷取（D-50）。 |

---

## 2. 鐵道系統劃分（D-25 暫定）

| 系統代碼（內部） | 名稱 | 營運業者 | 主要來源 | TDX 代碼 |
|---|---|---|---|---|
| `tra` | 臺鐵（含支線） | 國營臺灣鐵路公司 | TDX v3 | `TRA` |
| `thsr` | 台灣高鐵 | 台灣高速鐵路公司 | TDX v2 | `THSR` |
| `afr` | 阿里山林業鐵路 | 農業部林業及自然保育署阿里山林業鐵路及文化資產管理處 | TDX v3 | `AFR` |
| `trtc` | 台北捷運 | 臺北大眾捷運公司 | TDX v2 | `TRTC` |
| `ntmc` | 新北捷運（環狀線等） | 新北大眾捷運公司 | TDX v2 | `NTMC` |
| `ntdlrt` | 淡海輕軌 | 新北大眾捷運公司 | TDX v2 | `NTDLRT` |
| `ntalrt` | 安坑輕軌 | 新北大眾捷運公司 | TDX v2 | `NTALRT` |
| `tymc` | 桃園捷運 | 桃園大眾捷運公司 | TDX v2 | `TYMC` |
| `tmrt` | 台中捷運 | 臺中捷運公司 | TDX v2 | `TMRT` |
| `krtc` | 高雄捷運 | 高雄捷運公司 | TDX v2 | `KRTC` |
| `klrt` | 高雄輕軌 | 高雄捷運公司 | TDX v2 | `KLRT` |
| `sugar` | 糖業鐵道 | 台灣糖業公司 | 人工考證 | — |
| `tourist-*` | 獨立觀光鐵道（逐一確認） | 各營運單位 | 人工考證 | — |
| `historic-*` | 已全線廢止的歷史鐵道（例如林鐵舊線、糖鐵舊線） | — | 人工考證 | — |

- **2026-12-14 使用者採用本劃分**（D-25 ✅）；`tourist-*` 觀光鐵道**先不收錄**（B-6），`historic-*` 待有考證資料再新增。前 12 列已寫入系統種子 `supabase/seed/system/railway-systems.json`（只有業者與系統設定，沒有車站）。
- **不納入**：TDX 的 `TRTCMG`（貓空纜車，非鐵道，D-26）。
- 新北捷運三鶯線：2026-12-15 依官網確認已營運（首頁標示「全線正常運作」），暫歸 `ntmc`（D-50）。
- 業者全名以 Phase 2 匯入時官方資料為準。

---

## 3. 資料來源矩陣

圖例：✅ 有（規格或頁面明確記載）｜⚠️ 部分或需處理｜❌ 無｜❓ 未確認

### 3.1 欄位可得性

| 系統 | 來源 | 車站 ID | 名稱（中／英） | 經緯度 | 路線 | 站序 | 路段距離 | 線型 | 營運狀態 | 歷史資料 |
|---|---|---|---|---|---|---|---|---|---|---|
| 臺鐵 | TDX v3 | ✅ StationID／StationUID | ✅ | ✅ StationPosition（WGS84） | ✅ Line | ✅ StationOfLine | ✅ CumulativeDistance、LineNetwork `LineSegments[].Distance`、S2SDistance | ✅ Shape（WKT） | ❓ 無明確欄位 | ⚠️ 歷史服務（會員）有日期快照 |
| 高鐵 | TDX v2 | ✅ | ✅ | ✅ | ❌ 無 Line 端點 | ✅ StationOfLine | ✅ CumulativeDistance、S2SDistance | ✅ Shape | ❓ | ⚠️ 歷史服務 |
| 阿里山林鐵 | TDX v3 | ✅ | ✅ | ✅ | ✅ Line、Route | ✅ StationOfLine、StationOfRoute | ✅ CumulativeDistance、S2SDistance | ✅ Shape | ❓ | ❓ |
| 各捷運／輕軌 | TDX v2 | ✅（⚠️ 轉乘站可能依路線不同站碼，見 §5.2） | ✅ | ✅ | ✅ Line | ✅ StationOfLine | ✅ S2SDistance、CumulativeDistance | ✅ Shape（另有 EncodedPolyline） | ❓ | ⚠️ 歷史服務（Station、StationOfLine、Shape） |
| 臺鐵 | data.gov.tw 臺鐵車站基本資料集 | ❓ | ✅ | ✅（gps 欄） | ❓ | ❌ | ⚠️ 另有「臺鐵鐵路里程」資料集 | ❌ | ❓ | ❌ |
| 阿里山林鐵 | data.gov.tw 林鐵車站基本資料（WGS84）、路線車站基本資料 | ✅ StationID | ✅ | ✅ | ⚠️ 只有 LineID，無路線名稱 | ⚠️ 2021-05-05 版，本線與祝山線不完整（D-49） | ❌ CumulativeDistance 欄全空（2026-12-15 實際檔案） | ❌ | ❓ | ❌ |
| 阿里山林鐵 | 官網 | ❌ | ✅ 路線圖站名 | ❌ | ✅ 本線、支線 | ⚠️ 圖面 | ✅ 營業里程矩陣（標示 105 年 03 月 31 日更新） | ❌ | ✅ 首頁「林鐵本線／支線 正常行駛」、眠月線停駛封閉 | ⚠️ 文字說明 |
| 糖業鐵道 | 台糖官網景點頁 | ❌ | ⚠️ 景點文字 | ❌ | ⚠️ 文字（例如新營中興站—火燒店站） | ❌ | ⚠️ 文字（約 2.5 km） | ❌ | ⚠️ 公告文字 | ⚠️ 例如「八老爺路線已停駛」 |
| 歷史車站 | 文化部文資開放資料 data.boch.gov.tw | ⚠️ 文資案號 | ✅ caseName | ✅ longitude／latitude | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ 登錄日期、類別 |
| 全部 | OpenStreetMap | ⚠️ OSM ID（可能變動） | ✅ name、name:en | ✅ | ✅ route relation | ⚠️ relation 成員順序 | ⚠️ 可由幾何計算 | ✅ | ⚠️ disused／abandoned 標籤 | ⚠️ historic=railway_station |

### 3.2 存取、授權與成本

| 來源 | 存取方式 | 限制 | 授權 | 更新頻率 | 成本 |
|---|---|---|---|---|---|
| TDX | REST API；OAuth2 client credentials（token 有效 86400 秒） | 訪客：只能瀏覽器存取、每 IP 每日 20 次；會員：依訂閱方案（方案頁為 JS 頁面，**未讀到**）；HTTP 429 超頻、423 並行超過 50 次／秒、416 單 IP 超過 60 連線；token 端點每分鐘 20 次 | **未確認**（`/term` 為 JS 頁面未讀到）；旁證：data.gov.tw 上由 TDX 提供的資料集標示政府資料開放授權條款第 1 版 | 每筆回應含 `UpdateInterval`、`SrcUpdateInterval`；支援 `If-Modified-Since`（304） | 規格記載計費「計次 1,500 次／1 點；計量 150 MB／1 點」；是否有免費方案**未確認** |
| data.gov.tw | 資料集下載（JSON／CSV／ZIP） | 無金鑰 | 政府資料開放授權條款第 1 版：不限目的、免授權金、可衍生；**必須顯名**「提供機關／單位 [年份] [資料名稱與版本號]」並附授權連結；相容 CC BY 4.0 | 多數「不定期」，林鐵車站「每 1 年」 | 免費 |
| 阿里山林鐵官網 | 網頁 | — | 開放授權頁可見內容為無償、非專屬授權，須註明出處（頁面原始碼中另有一段「須先函本署同意」的註解文字，實際效力**未確認**） | 頁面各自標示 | 免費 |
| 台糖官網 | 網頁（ASP.NET，換頁需 postback） | 只讀到景點列表第 1 頁 | 未確認 | 公告不定期 | 免費 |
| 文資開放資料 | `data.boch.gov.tw` Swagger API，例如 `/opendata/v2/assetsCase/1.1.json`（古蹟）、`1.2.json`（歷史建築） | 下載在約 1.7–2 MB 處被截斷（雲端環境 proxy 或伺服器端，未判定）；`geo/{類別}.json` 回 HTTP 500 | v2 規格標示政府資料開放授權條款第 1 版 | 未確認 | 免費 |
| OpenStreetMap | Geofabrik 台灣區域檔（`taiwan-latest.osm.pbf` 約 319 MB，頁面標示數小時內更新）；Overpass API | Overpass 主站僅供 OSM 社群使用，用於 App 顯示「strongly discouraged」，需可識別 User-Agent、腳本限 1 連線 | **ODbL 1.0**：須顯示署名並說明依 ODbL 提供；散布資料需連結授權；衍生資料庫有分享相同授權義務 | 持續 | 免費 |

> **OSM 使用策略**：不在網站執行期間呼叫 Overpass；Phase 2 以 Geofabrik 區域檔離線擷取鐵道相關要素。由於 ODbL 的分享相同授權義務，**OSM 衍生資料與官方資料分開標示來源**（`ops.source_records`），並於資料來源頁顯名。是否構成「衍生資料庫」需在 Phase 2 依實際混用方式再評估（D-11）。

### 3.3 參考數字（僅供匯入後交叉比對，**不作為分母**）

| 來源 | 原文 | 擷取 |
|---|---|---|
| 台北捷運官網路線簡介（頁面標示資料更新 115-08-30） | 「5 條路線、營運車站 118 個」 | 2026-12-14 |
| 高鐵官網車站資訊頁 | 列出南港至左營 12 站 | 2026-12-14 |
| 鐵道誌 App Store 描述 | 「全臺 39 條路線、589 個車站」 | 2026-12-14（第三方自述，範圍與本專案不同） |
| 阿里山林鐵官網營業里程表 | 列 15 站；阿里山至嘉義 71.60 km（105 年 03 月 31 日更新）。**2026-12-15 再查：頁面（/0000120）已不存在（404）** | 2026-12-14 |

---

## 4. 可信度分級

| 等級 | 定義 | 例子 | 預設用途 |
|---|---|---|---|
| **A** | 官方機關或營運業者發布的結構化資料 | TDX、data.gov.tw 機關資料集 | 正式主資料 |
| **B** | 開放社群資料，可追溯 | OSM | 補線型、補缺漏座標，需標示 |
| **C** | 人工考證，有可引用來源（官網文字、文資登錄、文獻、照片） | 糖鐵站點、歷史站址 | 正式主資料，畫面顯示「人工考證」 |
| **D** | 未證實（只有單一非權威來源或推測） | 位置不明的舊站 | 不列入預設分母，畫面標示「未證實」 |

規則：低可信度來源不得自動覆寫高可信度欄位；任何 C、D 等級資料都必須記錄來源說明（`source_note` 或 `ops.data_revisions.source_ref`）。

---

## 5. 匯入計畫（Phase 2）

### 5.1 流程
```mermaid
flowchart TD
    K[使用者提供 TDX 金鑰<br/>雲端環境秘密] --> F[擷取 TDX API<br/>原始 JSON 存 data/raw（不進 Git）]
    F --> V[Zod 驗證結構<br/>記錄 UpdateInterval]
    V --> N[正規化<br/>站名、座標、站序、距離]
    N --> M[合併規則<br/>捷運轉乘站、跨系統群組]
    M --> S[建立路段<br/>相鄰站 + 官方距離]
    S --> G[線型切分<br/>Shape 依站點投影切成路段]
    G --> D[dry-run 差異報告<br/>Markdown]
    D --> R{人工審核}
    R -- 核准 --> W[寫入 rail + source_records + data_revisions]
    R -- 退回 --> N
    H[人工考證 CSV／YAML<br/>糖鐵、歷史站、觀光鐵道] --> V
```

**Phase 2A 實作對照（2026-12-14）**：
| 流程步驟 | 實作 | 狀態 |
|---|---|---|
| 擷取 TDX | `scripts/import/tdx/client.mts`（金鑰只讀環境變數；原始回應存 `data/raw/`） | 已寫，**未對真實 API 執行**（無金鑰） |
| Zod 驗證、正規化 | `tdx/schemas.mts`、`tdx/normalize.mts`（依 Swagger 規格；缺值不補、列入問題清單） | 以虛構回應測試 |
| 合併規則 | `review.mts`：同系統同名列候選，依 `data/review/<system>.yaml` 審核結果合併（D-42） | 以虛構路網測試 |
| 建立路段與里程 | `apply.mts`：相鄰站；S2SDistance 優先、其次累積里程差、都沒有為 `none` | 以虛構路網測試 |
| 線型切分 | Phase 3B 不用 TDX Shape，改以 OSM 軌道路網最短路徑求各路段線型（`scripts/import/geometry/`，D-60） | ✅ |
| dry-run 差異報告 | `report.mts`（Markdown，`data/reports/`） | 已實測 |
| 人工審核 → 寫入 | `--apply`；有未審核合併候選時拒絕 | 已實測 |
| 人工考證 | `manual.mts` + `data/manual/_template.yaml`（每筆需可信度 C／D 與來源說明） | 範本已建立，尚無資料 |

**Phase 3B 線型（OpenStreetMap，D-60，2026-12-15）**：
- 來源：OSM 軌道（Overpass，maps.mail.ru 鏡像）；擷取條件在 `data/review/geometry-queries.yaml`，精簡後的路段線型存 `data/sources/osm-geometry/<系統>/segments.geojson`，OSM 原始擷取檔不進版控。
- 結果：11 個系統 549 段全部有線型。臺鐵 244 段與官方里程比對誤差中位數 1.14%、合計差 0.19%；林鐵合計差 -0.78%。
- 里程：287 段原本沒有長度（高鐵、捷運、輕軌與林鐵神木線 1 段），補上線型長度 `length_source = geometry`，畫面標示「約／估算」；官方里程 262 段不覆寫（BR-13）。
- 網站：`npm run export:rail` 另產生 `public/data/rail-geometry-<雜湊>.json`（約 180 KB，傳輸壓縮後約 50 KB），依 ODbL 標示「© OpenStreetMap contributors」。

**Phase 2B 臺鐵（data.gov.tw，D-48，2026-12-15）**：
| 項目 | 內容 |
|---|---|
| 指令 | `npm run import -- datagov-fetch tra`（下載到 `data/raw/datagov/tra/`，不進 Git）→ `npm run import -- datagov tra`（dry-run）→ 加 `--apply` 寫入 |
| 收錄範圍 | `data/review/tra-scope.yaml`：12 條客運路線收錄、12 條非客運或舊線排除、1 個票務代碼排除 |
| 站序與里程 | 依「臺鐵鐵路里程」的累積里程排序與相減 |
| 2026-12-15 真實資料試跑 | 車站 242、路線 12、路段 244（全部有官方里程，400 m～23.3 km）；所有車站都有座標；同名候選 0；重複匯入第二次 0 新增 0 變更 |
| 未建立的站碼 | 收錄路線內 32 個站碼在車站資料查不到（列於報告附錄，不猜站名） |

**Phase 2B 台灣高鐵（OSM＋官網，D-50，2026-12-15）**：
| 項目 | 內容 |
|---|---|
| 指令 | `npm run import -- osm-fetch thsr`（擷取到 `data/sources/osm-thsr/`，進版控）→ `npm run import -- osm thsr`（dry-run）→ 加 `--apply` 寫入 |
| 範圍檔 | `data/review/thsr-scope.yaml`：12 站的官方代碼、站名與 OSM 元素對應；站序依官網訂票區車站選單 |
| 2026-12-15 試跑 | 車站 12、路線 1、路段 11（無里程）；OSM 12 站全部對上、名稱相同；冪等通過 |
| 座標核對 | 與臺鐵共站或相鄰車站（可信度 A）距離 23～350 公尺 |
| 被擋下的官方來源 | 鐵道局「高鐵車站資料」CSV（防機器人驗證頁）、國土測繪中心「高鐵車站」圖層（HTTP 403），未嘗試繞過 |

**Phase 2B 台北捷運（OSM＋官網，D-50，2026-12-15）**：
| 項目 | 內容 |
|---|---|
| 指令 | `npm run import -- osm-fetch trtc`（擷取到 `data/sources/osm-trtc/`，進版控）→ `npm run import -- osm trtc`（dry-run）→ 加 `--apply` 寫入 |
| 範圍檔 | `data/review/trtc-scope.yaml`：109 站的官方代碼、站名與 OSM 元素對應；站序依官網首頁車站選單的官方代碼；環狀線屬新北捷運，不在本檔 |
| 2026-12-15 試跑 | 車站 109、路線 7（含新北投、小碧潭支線）、站序 8 組（中和新蘆線含蘆洲型態）、路段 117（無里程）；OSM 110 個節點全部對上或排除；冪等通過 |
| 座標核對 | 臺北捷運車站出入口座標（data.gov.tw 128428，只用於核對）：109 站與最近出口距離 ≤ 99 公尺（中位數 36 公尺） |
| OSM 標籤 | 多數車站標 `network=臺北捷運`；廣慈/奉天宮標 `operator=台北捷運`，查詢合併兩種 |

**Phase 2B 新北捷運、淡海輕軌、安坑輕軌（OSM＋官網，D-50，2026-12-15）**：
| 項目 | 內容 |
|---|---|
| 指令 | `npm run import -- osm-fetch <ntmc｜ntdlrt｜ntalrt>` → `npm run import -- osm <系統>`（dry-run）→ 加 `--apply` 寫入 |
| 範圍檔 | `data/review/ntmc-scope.yaml`（環狀線 14 站、三鶯線 12 站）、`ntdlrt-scope.yaml`（淡海輕軌 14 站，濱海沙崙分岔）、`ntalrt-scope.yaml`（安坑輕軌 9 站） |
| 官方依據 | 新北捷運官網各線「車站站名及位置一覽表」、淡海輕軌營運路線圖 PDF |
| 2026-12-15 試跑 | ntmc 新增 54（車站 26、路線 2、路段 24）；ntdlrt 新增 30（車站 14、路線 1、站序 2 組、路段 13）；ntalrt 新增 19（車站 9、路線 1、路段 8）；均無里程；冪等通過；使用者同意後寫入 |
| 座標核對 | 與台北捷運、臺鐵共站車站相距 20～339 公尺；OSM `ref` 與官方代碼全部相同 |

**Phase 2B 桃園捷運（OSM＋官網，D-50，2026-12-15）**：
| 項目 | 內容 |
|---|---|
| 指令 | `npm run import -- osm-fetch tymc` → `npm run import -- osm tymc`（dry-run）→ 加 `--apply` 寫入 |
| 範圍檔 | `data/review/tymc-scope.yaml`：機場捷運 A1–A22（22 站）；A23 與綠線官網未列入車站資訊，不收 |
| 官方依據 | 桃園捷運官網「車站資訊」選單、「路線說明」頁 |
| 2026-12-15 試跑 | 新增 45（車站 22、路線 1、路段 21，無里程）；冪等通過；使用者同意後寫入 |
| 座標核對 | 與其他系統共站車站相距 100～417 公尺；OSM `ref` 與官方代碼全部相同 |

**Phase 2B 台中捷運（OSM＋官網，D-50，2026-12-15）**：
| 項目 | 內容 |
|---|---|
| 指令 | `npm run import -- osm-fetch tmrt` → `npm run import -- osm tmrt`（dry-run）→ 加 `--apply` 寫入 |
| 範圍檔 | `data/review/tmrt-scope.yaml`：綠線 103a–119（18 站）；藍線官網沒有車站資訊，不收 |
| 官方依據 | 台中捷運官網「車站資訊」頁的車站資料（`SequenceNo`）、「綠線路線圖完整說明」 |
| 2026-12-15 試跑 | 新增 37（車站 18、路線 1、站序 1 組、路段 17，無里程）；冪等通過；使用者同意後寫入 |
| 座標核對 | 大慶↔臺鐵大慶 46 公尺、高鐵臺中站↔臺鐵新烏日 80 公尺、↔高鐵台中 298 公尺、烏日↔臺鐵烏日 248 公尺；OSM `ref` 與官方代碼全部相同 |
| 匯入漏洞 | 試跑發現同一來源下不同系統代碼相撞（`g`），已以 migration 修正（D-51） |

**Phase 2B 高雄捷運、高雄輕軌（OSM＋官網，D-50，2026-12-15）**：
| 項目 | 內容 |
|---|---|
| 指令 | `npm run import -- osm-fetch <krtc｜klrt>` → `npm run import -- osm <系統>`（dry-run）→ 加 `--apply` 寫入 |
| 範圍檔 | `data/review/krtc-scope.yaml`（紅線 25 站、橘線 14 站，美麗島共站，共 38 站）、`klrt-scope.yaml`（環狀輕軌 38 站，`isLoop`） |
| 官方依據 | 高雄捷運官網首頁「捷運站點」「輕軌站點」選單；子頁面在雲端環境逾時（未繞過） |
| 站序核對 | OSM 路線 relation 4174827／4174828（紅、橘線）、6826886（環狀輕軌順行，C21A 在 C20 與 C21 之間） |
| 2026-12-15 試跑 | krtc 新增 79（車站 38、路線 2、站序 2 組、路段 37）；klrt 新增 78（車站 38、路線 1、站序 1 組、路段 38，含 C37–C1 閉合段）；均無里程；冪等通過；使用者同意後寫入 |
| 座標核對 | 與臺鐵、高鐵共站或相鄰車站相距 31～172 公尺；OSM `ref` 與官方代碼全部相同 |

**Phase 2B 阿里山林鐵（data.gov.tw，D-49，2026-12-15）**：
| 項目 | 內容 |
|---|---|
| 原始檔 | 雲端環境連不到 data.moa.gov.tw（B-7），由使用者以瀏覽器下載後提供；例外放入版控 `data/sources/datagov-afr/`（含 manifest、sha256） |
| 指令 | `npm run import -- datagov afr`（dry-run）→ 加 `--apply` 寫入；不需下載步驟 |
| 收錄範圍 | `data/review/afr-scope.yaml`：神木線（LineID 3）、沼平線（LineID 4）收錄，名稱依官網支線頁核對；本線依官網時刻表與票價表整理 16 站（`curatedLines`，取代不完整的 LineID 1）；祝山線依官網支線頁與車站頁整理 4 站並附官方距離（取代 LineID 2）；第一分道、第二分道（374、375）判斷為分道點不收錄（待使用者確認） |
| 2026-12-15 真實資料試跑 | 車站 20（全部有座標）、路線 2、路段 2（無官方里程，`length_source = none`）；同名候選 0；重複匯入第二次 0 新增 0 變更；17 座車站暫不在任何收錄路線上 |
| 本線（2026-12-15） | 16 站、15 路段；交叉檢查開放資料 LineID 1 通過；里程依官網各車站頁「里程」欄（嘉義 0 → 阿里山 71.6 km） |
| 祝山線（2026-12-15） | 阿里山→沼平→對高岳→祝山，3 路段，里程依官網車站頁「距阿里山車站」（1.3、4.9、6.25 km）；交叉檢查開放資料 LineID 2 通過 |
| 站名 | 官網與開放資料不一致時以開放資料為準（使用者確認）：鹿滿、木屐寮 |

### 5.2 已知需特別處理的問題
1. **捷運轉乘站站碼**：TDX Metro 的 StationID 規格只寫「車站代碼」，捷運轉乘站可能依路線給不同代碼。BR-22 要求同系統同一站只有一筆身分 → 以 StationTransfer（TRTC、NTMC、TYMC 有此端點）＋站名＋距離閾值合併，產生待審清單，**不自動合併**。
2. **TRTC 與 NTMC 共用車站**：TDX ODDistance 將台北捷運合併為 `TRTC_NTMC`，顯示兩系統在距離計算上有交集；兩系統車站是否共用同一身分需依 BR-20（不同系統各自獨立）處理並建立群組。
3. **StationID 穩定性**：規格未說明 StationID 跨版本是否不變 → 以內部 `code` 為永久識別碼（D-09），StationID 只存在 `source_records.external_id`。
4. **高鐵無 Line 端點**：由 StationOfLine 建立單一路線。
5. **線型切分**：Shape 為整條路線 WKT，需依車站投影點切分為路段線型；失敗時路段 `geom` 可為 NULL，不影響完乘計算。（D-48 後不用 TDX；Phase 3B 改用 OSM 軌道路網，見下方「Phase 3B 線型」與 D-60）
6. **里程**：優先使用 S2SDistance 或 LineNetwork 的站間距離（`length_source = official`），否則由線型計算（`geometry`），都沒有則 `none`（BR-13）。
7. **行政區**：TDX 車站有地址欄位，但行政區代碼需另以內政部行政區界（待確認資料集）進行空間比對。
8. **營運狀態**：TDX 無明確營運狀態欄位 → 從來源消失、官方公告、人工確認三者判斷，一律走待審。
9. **阿里山林鐵**：TDX 與 data.gov.tw 皆有資料，交叉比對；官網路線圖站名（含眠月線、水山線等）與 TDX 差異列入人工審核。（D-48 後只用 data.gov.tw；雲端下載受阻，改由使用者提供，D-49）
10. **文資開放資料下載截斷**：Phase 2 改用分段下載或其他類別端點重試；仍失敗則記錄並改以國家文化資產網人工查詢。

### 5.3 匯入順序建議
1. 臺鐵 → 2. 高鐵 → 3. 台北捷運 → 4. 其他捷運與輕軌 → 5. 阿里山林鐵 → 6. 糖鐵（人工）→ 7. 歷史車站（人工，可長期逐步補充）→ 8. 觀光鐵道（範圍確認後）。
（2026-12-15 依 D-48 調整：臺鐵 → 阿里山林鐵（D-49）→ 高鐵（OSM＋官網，D-50）→ 台北捷運（OSM＋官網，D-50）→ 新北捷運與輕軌 → 桃園 → 台中 → 高雄 → 其餘不變。）

### 5.4 網站使用的匯出檔（Phase 3A，D-53）
- `npm run export:rail` 把容器資料庫的鐵道主資料匯出到 `src/data/rail/generated/`（`rail-network.json`＋`manifest.json`＋`README.md`），進版控，網站直接讀取。
- `manifest.json` 記錄各系統車站數、最近一次套用的匯入批次與 sha256；`npm run export:rail -- --check` 檢查匯出檔是否與資料庫一致。
- **授權**：OSM 衍生的資料（高鐵、各捷運與輕軌的座標與站名）依 ODbL 標示「© OpenStreetMap contributors」並以相同授權提供；政府開放資料（臺鐵、林鐵）依政府資料開放授權條款顯名。顯名寫在匯出檔 README、車站頁「資料來源」區塊與地圖署名。

---

## 6. 受限網址與後續處理

| 網址 | 狀況 | 後續處理 |
|---|---|---|
| https://tdx.transportdata.tw/pricing | JS 頁面，擷取只得標題；背後 API 的請求被本環境權限機制拒絕 | 使用者註冊後於會員後台查看方案，或以瀏覽器開啟後告知；Phase 2 前確認 |
| https://tdx.transportdata.tw/term | JS 頁面，未讀到授權條款 | 同上；確認顯名文字後寫入 `ops.data_sources` |
| https://www.taisugar.com.tw/chinese/Attractions_index.aspx?n=10048 第 2、3 頁 | ASP.NET postback 換頁 | Phase 2 以瀏覽器（Playwright）擷取或人工整理 |
| https://data.boch.gov.tw/opendata/v2/assetsCase/geo/* | HTTP 500 | 改用非 geo 端點（含經緯度欄位） |
| https://data.boch.gov.tw/opendata/v2/assetsCase/1.2.json | 下載約 1.7–2 MB 時被截斷 | 重試、分段、或於其他網路環境下載 |
| https://www.boch.gov.tw/home/zh-tw/opendata | HTTP 403（資安阻擋頁） | 改以 data.boch.gov.tw 規格中的授權說明為準 |
| https://data.moa.gov.tw/Service/OpenData/TransService.aspx?UnitId=uWzts6tDsfTH 、…UnitId=nt2lgeO7QEsj（林鐵車站、路線車站） | 2026-12-15 雲端環境三次嘗試皆在 TLS 交握時被切斷（代理回報 tunnel closed mid exchange），未取得資料（B-7） | **2026-12-15 已處理**：使用者以瀏覽器下載後提供，放入 `data/sources/datagov-afr/`（D-49）；更新資料時同樣由使用者提供 |
| https://www.rb.gov.tw/public/files/artsinfo/1548663003-0.csv （鐵道局高鐵車站資料）、TGOS「高鐵車站」圖層 zip | 2026-12-15 前者回傳防機器人驗證頁、後者 HTTP 403 | 未嘗試繞過；高鐵改用 OSM＋官網（D-50） |
| https://download.geofabrik.de/asia/taiwan-latest.osm.pbf 、https://overpass-api.de/ | 2026-12-15 雲端環境連線被重置（B-8） | **2026-12-15 已處理**：改用 maps.mail.ru 的 Overpass 鏡像（D-50）；擷取檔放進版控以防鏡像失效 |
| https://nchdb.boch.gov.tw/assets/advanceSearch | 結果由 JS 產生 | Playwright 或人工查詢 |
| https://www.rb.gov.tw/（交通部鐵道局） | Incapsula JS 驗證頁 | 人工以瀏覽器查閱 |
| 「觀光鐵道」專責官方資料來源 | 未找到 | 2026-12-14 使用者決定先不收錄；日後確認清單再處理 |

---

## 7. 已確認存在的官方資料集與頁面

**TDX API 規格（Swagger／OAS，可匿名下載）**
- 基礎 v2：https://tdx.transportdata.tw/webapi/File/Swagger/V2/268fc230-2e04-471b-a728-a726167c1cfc （basePath `/api/basic`）
- 基礎 v3：https://tdx.transportdata.tw/webapi/File/Swagger/V3/5fa88b0c-120b-43f1-b188-c379ddb2593d
- 歷史 v2：https://tdx.transportdata.tw/webapi/File/Swagger/V2/e8e2f815-5e65-4b13-84fb-d208e1bb2bf5 （`/api/historical`）
- GIS v3：https://tdx.transportdata.tw/webapi/File/Swagger/V3/30bc573f-0d73-47f2-ac3c-37c798b86d37

**TDX 主要端點（照規格原文）**
| 業者 | 版本 | 端點 |
|---|---|---|
| TRA | v3 | `/v3/Rail/TRA/{Network, Station, StationExit, StationFacility, Line, StationOfLine, Shape, LineNetwork, LineTransfer, StationTransfer, ODFare, Operator}` |
| THSR | v2 | `/v2/Rail/THSR/{Station, StationOfLine, Shape, StationExit, StationFacility, ODFare}` |
| Metro | v2 | `/v2/Rail/Metro/{Station, StationOfLine, Line, Shape, ODFare}/{RailSystem}`；`Network`、`StationExit`、`LineTransfer`、`StationTransfer`、`S2STravelTime` 僅部分系統 |
| AFR | v3 | `/v3/Rail/AFR/{Network, Station, Line, StationOfLine, Shape, ODFare, Route, StationOfRoute}` |
| 跨系統 | v2 | `/v2/Rail/S2SDistance/{RailSystem}`、`/v2/Rail/ODDistance/{RailSystem}` |
| GIS | v3 | `/V3/Map/Rail/Network/Station/OperatorCode/{OperatorCode}`（可輸出 GeoJSON）、`/v3/Map/Rail/Segment/{RailSystem}` |

**TDX 會員申請**（依官方 GitHub 範例 https://github.com/tdxmotc/SampleCode ）：於 https://tdx.transportdata.tw/register 註冊並完成 Email 驗證 → 等待帳號審核 → 於會員後台取得 Client Id／Client Secret。

**data.gov.tw 資料集**（皆為政府資料開放授權條款第 1 版、免費）
| 標題 | 提供機關 | 格式 | 更新 | 網址 |
|---|---|---|---|---|
| 臺鐵車站基本資料集 | 國營臺灣鐵路公司 | JSON | 不定期 | https://data.gov.tw/dataset/33425 |
| 臺鐵鐵路里程 | 國營臺灣鐵路公司 | JSON | 不定期 | https://data.gov.tw/dataset/6999 |
| 林鐵處_林鐵車站基本資料 | 農業部 | JSON | 每 1 年 | https://data.gov.tw/dataset/136446 |
| 林鐵處_路線車站基本資料 | 農業部 | JSON | 不定期 | https://data.gov.tw/dataset/139579 |
| 臺北捷運車站出入口座標 | 臺北大眾捷運公司 | CSV | 不定期 | https://data.gov.tw/dataset/128428 |
| 臺北都會區大眾捷運系統車站點位圖 | 臺北市捷運工程局 | JSON | 不定期 | https://data.gov.tw/dataset/121140 |
| 機場捷運車站位置座標 | 交通部鐵道局 | CSV | 不定期 | https://data.gov.tw/dataset/96942 |
| 臺鐵車站／捷運車站（交通路網數值圖） | 內政部國土測繪中心 | ZIP | 不定期 | https://data.gov.tw/dataset/73226 、https://data.gov.tw/dataset/73233 |
| 鐵道局改建及新建車站站名 | 交通部鐵道局 | CSV | 不定期 | https://data.gov.tw/dataset/96933 |

**業者官網（均可連線）**：台北捷運 https://www.metro.taipei/ 、新北捷運 https://www.ntmetro.com.tw/ （車站資訊分淡海輕軌、安坑輕軌、環狀線、三鶯線）、桃園捷運 https://www.tymetro.com.tw/ 、台中捷運 https://www.tmrt.com.tw/ 、高雄捷運 https://www.krtc.com.tw/ 、高鐵 https://www.thsrc.com.tw/ 、臺鐵 https://www.railway.gov.tw/ （另有觀光列車頁：鳴日號、藍皮解憂號、環島之星等）、國家鐵道博物館 https://www.nrm.gov.tw/ 。

**糖業鐵道（台糖景點頁已讀到的觀光五分車）**：新營（中興站—火燒店站）、烏樹林、蒜頭（頁面公告高鐵線自 115 年 10 月 15 日起暫停行駛 180 天）、橋頭；溪湖頁面只提及保存的五分車站與蒸汽機車，是否行駛未確認。台糖景點列表其餘頁面未讀取。

---

## 8. 參考產品研究

> 擷取日期 2026-12-14。只記錄頁面文字可確認的功能；標「宣稱」者為產品自述。**本專案只借鏡操作模式，不複製任何原始碼、品牌識別、圖示或設計素材。**

| 產品 | 可存取 | 已確認的相關功能 | 借鏡 | 不採用 |
|---|---|---|---|---|
| **鐵道誌**（App Store id6816993501；開發者 SungHyuk Yoon；1.0.1，2026-10-05） | ✅ App Store 頁與 iTunes lookup | 全台路網地圖；點車站標記造訪；路線以代表色塗滿；「一次輸入整段區間」；轉乘站整合；印章簿；GPS 附近車站；歷史補登；每站照片筆記；只看未搭路線篩選；iCloud 同步；JSON／CSV 匯出；完乘紀念卡片；Pro 才有詳細統計與縣市熱度地圖。資料來源自述為政府資料開放平臺與 OSM | 區間一次輸入、轉乘站合併、未搭路線篩選、JSON／CSV 匯出 | 付費牆統計、浮水印、3D 前面展望（範圍外） |
| **軌島** railisland.tw | ✅（SPA，更新紀錄文字可讀） | 收集地圖：路網轉灰、只亮已搭區間；路線完乘率，**共用路段同時計入多條線**；車站章分「完乘起訖自動成章」與「人在月台按蓋章升級為到訪章」兩階段；成就徽章；PWA；登入時詢問是否合併本機資料 | 共用路段規則（BR-12）；搭過與到訪分開（呼應 BR-04、BR-10）；灰階路網上色 | 即時列車、點數、3D（範圍外） |
| **ExploreStamp** | ✅ | GPS 半徑打卡（車站 250 m）；每地點一枚章、章上印首次造訪日期，重複造訪記入月曆；依分類換外框（鐵道為車票形）；月曆以當日照片為封面；主題收集；不需登入、位置只在打卡時讀一次 | 首次日期上章＋每次進月曆、分類外框、照片月曆 | GPS 自動判定（本專案 GPS 只輔助，BR-03） |
| **Inkstamp Map** | ✅ | 已蓋／想去兩種狀態；依地區、路線追蹤進度；CSV 匯出；PMTiles + MapLibre；免費版 15 枚上限 | 想去清單、PMTiles 技術方向 | 數量上限 |
| **Polarsteps** | ✅ 首頁；隱私頁需 JS 未讀到 | 自動記錄路線、step 時間軸、地圖統計、Trip Reel、旅行書、三級可見範圍 | step 時間軸、旅行結束後回顧 | 背景 GPS 追蹤 |
| **Day One** | ✅ | On This Day、端對端加密、日曆檢視、地圖檢視、標籤、範本、匯出、印書；首頁未提及共享日記 | 「去年今天」、日曆／地圖切換、心得範本 | — |
| **Wanderlog** | ✅ | 行程與地圖同畫面、旅伴即時共同編輯、記帳分帳、清單、旅行日誌 | 雙人共同編輯、清單與行程整合、花費 | AI、訂房、航班 |
