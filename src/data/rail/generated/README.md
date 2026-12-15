# 鐵道主資料靜態匯出（D-53）

本資料夾由 `npm run export:rail` 從容器內資料庫產生，**不要手動修改**。網站只透過 `src/data/rail/network.ts` 讀取。

- `rail-network.json`：業者、系統、路線（含站序 variant）、車站（含站址、別名、轉乘群組）、路段。
- `manifest.json`：筆數、檔案 sha256、路段線型檔名、各系統最近一次實際寫入的匯入批次。
- 路段線型另存 `public/data/rail-geometry-<sha256 前 8 碼>.json`（地圖在瀏覽器載入後才取得，D-59、D-60），每個路段一筆，座標從 a 站到 b 站。

只包含公開的鐵道主資料，不含任何私人紀錄。

## 授權與出處

本資料集整合多個來源，每座車站的 `sources` 欄位列出它的來源代碼，完整授權見網站「設定 → 鐵道資料來源與授權」（`/settings/data/sources`）。

- **OpenStreetMap**（高鐵、各捷運與輕軌的座標與英文站名）：© OpenStreetMap contributors，依 [Open Database License（ODbL）1.0](https://opendatacommons.org/licenses/odbl/1-0/) 提供。由 OSM 衍生的部分以相同的 ODbL 1.0 授權提供。
- **政府資料開放平臺**（臺鐵、阿里山林鐵）：依[政府資料開放授權條款第 1 版](https://data.gov.tw/license)顯名，資料集名稱見資料來源頁。
- **各營運業者官網**：只引用車站代碼、名稱與順序等事實資料。

路段長度的來源見 `lengthSource`：`official` 為官方里程；`geometry` 為依 OpenStreetMap 軌道線型計算的估算長度（D-60），畫面標示「約」；`none` 為沒有長度。
