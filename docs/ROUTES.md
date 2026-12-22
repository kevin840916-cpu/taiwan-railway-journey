# 網站路由與權限（ROUTES）

> 框架：Next.js App Router。路由群組以括號表示，不出現在網址中。
> 權限定義見 [SECURITY.md](./SECURITY.md#10-存取限制總結)；頁面內容見 [UI_SPEC.md](./UI_SPEC.md)。

## 權限等級
| 代號 | 說明 |
|---|---|
| `public` | 不需登入 |
| `auth` | 需登入（尚未加入共享空間者只能看到等待頁） |
| `member` | 需登入且為共享空間成員 |
| `owner` | 需為共享空間 owner |
| `server` | 僅伺服器內部或排程呼叫（需密鑰），不供瀏覽器 |

所有非 `public` 路由由 `middleware.ts`（Next.js 16 起名稱可能為 `proxy.ts`，Phase 1 依實際版本確認）刷新 Session 並導向 `/login`；頁面與 Server Action 內再做一次伺服器端成員檢查。

## 1. 公開路由 `(public)`
| 路徑 | 權限 | 說明 | Phase |
|---|---|---|---|
| `/login` | public | Email 6 位數驗證碼登入（D-20；`?next=` 登入後返回） | 4 |
| ~~`/auth/callback`~~ | — | **不建立**：只用驗證碼、不用登入連結，不需要回呼（D-20） | — |
| `/invite/[token]` | public | 驗證邀請並引導登入、加入空間 | 4 |
| `/waiting` | auth | 已登入但尚未加入空間（實際放在 `(public)` 群組） | 4 |
| `/offline` | public | PWA 離線提示頁 | 7 |

## 2. 應用路由 `(app)`（主要導覽五大入口）
| 路徑 | 權限 | 頁面 | 導覽 | Phase |
|---|---|---|---|---|
| `/` | auth | 導向 `/map` | — | 1 |
| `/map` | member | **探索地圖**（首頁）。查詢參數：`?system=`、`?line=`、`?status=`、`?county=`、`?layer=historical,wishlist,cats`、`?station=[code]`（開啟車站面板）、`?view=joint\|me\|partner\|any` | ① | 1 殼／3 地圖 |
| `/lines` | member | **鐵道路線**：系統分類與路線列表 | ② | 1 殼／3 |
| `/lines/[system]` | member | 系統總覽、完成率 | ② | 3 |
| `/lines/[system]/[line]` | member | 路線完整站序、完乘率、未造訪車站 | ② | 3 |
| `/stations/[code]` | member | 車站專屬頁 | — | 3 主資料／4 紀錄 |
| `/stations/[code]/sites/[siteKey]` | member | 站址專屬頁（`siteKey`：`current` 或 `<角色>-<序號>`，不暴露資料庫 UUID） | — | 3 |
| `/trips` | member | **旅行日誌**列表 | ③ | 1 殼／5 |
| `/trips/calendar` | member | 日曆檢視 | ③ | 5 |
| `/trips/new` | member | 新增旅行（含歷史補登） | ③ | 5 |
| `/trips/[tripId]` | member | 旅行詳情：地圖、時間軸、相簿、花費 | ③ | 5 |
| `/trips/[tripId]/edit` | member | 編輯旅行 | ③ | 5 |
| `/life` | member | **生活圖鑑**：分類瀏覽 | ④ | 1 殼／5 |
| `/life/new` | member | 新增生活紀錄 | ④ | 5 |
| `/life/[experienceId]` | member | 生活紀錄詳情 | ④ | 5 |
| `/life/places/[placeId]` | member | 地點頁（同一店家多次紀錄） | ④ | 5 |
| `/life/passport` | member | 鐵道護照（印章、成就） | ④ | 6 |
| `/life/wishlist` | member | 願望清單 | ④ | 6 |
| `/life/cats` | member | **鐵道貓咪圖鑑**：收藏卡片、毛色／車站／最愛篩選、「待確認」分頁 | ④ | 5 |
| `/life/cats/encounters` | member | 貓咪相遇時間軸 | ④ | 5 |
| `/life/cats/[catId]` | member | 貓咪個體頁（合併與復原以頁內對話框處理，不另開路由）；被合併個體導向目標個體 | ④ | 5 |
| `/footprints` | member | **我們的足跡**：統計總覽 | ⑤ | 1 殼／7 |
| `/footprints/achievements` | member | 成就列表 | ⑤ | 6 |
| `/footprints/[year]` | member | 年度回顧（`year` 為四位數字） | ⑤ | 7 |

## 3. 快速紀錄 `(app)/record`
以平行路由 + 攔截路由在目前頁面上開啟 Bottom Sheet／對話框；直接開啟網址時顯示完整頁面。
| 路徑 | 權限 | 說明 | Phase |
|---|---|---|---|
| `/record/visit` | member | 快速登記造訪（`?station=[code]` 預填） | 4 |
| `/record/ride` | member | 新增區間乘車（`?system=`、`?from=`、`?to=` 預填） | 4 |
| `/record/experience` | member | 快速新增生活紀錄（`?visit=` 預填關聯） | 5 |
| `/record/cat` | member | 新增貓咪相遇（三種路徑；`?station=`、`?visit=`、`?trip=`、`?cat=` 預填） | 5 |
| `/visits/[visitId]` | member | 單次造訪詳情與編輯 | 4 |
| `/rides/[rideId]` | member | 單次乘車詳情與編輯 | 4 |

## 4. 使用者選單 `(app)/settings`
| 路徑 | 權限 | 說明 | Phase |
|---|---|---|---|
| `/settings` | auth | 設定首頁 | 1 殼 |
| `/settings/profile` | auth | 個人資料、預設視角 | 4 |
| `/settings/workspace` | member | 成員列表 | 4 |
| `/settings/workspace/invite` | owner | 建立／撤銷邀請 | 4 |
| `/settings/privacy` | member | 照片位置預設、定位說明 | 5 |
| `/settings/data` | member | 匯出、最近刪除、備份狀態 | 7 |
| `/settings/data/sources` | member | 鐵道資料來源與授權顯名 | 2 |

## 5. Route Handlers（API）
| 路徑 | 方法 | 權限 | 說明 | Phase |
|---|---|---|---|---|
| `/api/health` | GET | public | 健康檢查，不回傳任何資料 | 1 |
| `/api/me/station-status` | GET | member | 目前視角（`?view=`）的車站狀態，地圖畫好後才取得；`Cache-Control: private, no-store`；未登入 401、非成員 403 | 4 |
| ~~`/api/stations/nearby`~~ | — | — | **不建立**：改在瀏覽器以靜態資料計算，使用者座標不送出（D-56） | — |
| ~~`/api/stations/search`~~ | — | — | **不建立**：改在瀏覽器搜尋（D-56） | — |
| ~~`/api/geo/lines/[system]`~~ | — | — | **3A 不建立**：路線與車站隨頁面以靜態資料提供（D-53）；Phase 4 改讀 Supabase 時再評估 | — |
| `/api/cats/by-station` | GET | member | 地圖貓咪圖層：`station_id → 貓咪數`，**不含精確相遇座標**（BR-111） | 3 介面／5 資料 |
| `/api/media/upload-url` | POST | member | 簽發上傳 URL | 5 |
| `/api/media/[mediaId]` | GET | member | 302 至短效簽名網址 | 5 |
| `/api/export` | POST | member | 建立匯出工作 | 7 |
| `/api/cron/purge` | POST | server | 清除超過 30 天的軟刪除資料 | 7 |

> 寫入操作優先使用 Server Actions；Route Handler 只用於需要 GET 快取、檔案或外部呼叫的情境。

## 6. 路由慣例
- 貓咪相關路由採既有 `/life`、`/record` 慣例（D-27），不使用需求原文的 `/library/cats`、`/records/new/cat`。
- 車站網址使用永久 `code`（[DATABASE.md §4.4](./DATABASE.md#44-railstations-車站身分)），不使用名稱，改名不影響網址。
- 私人資料網址使用 uuid；即使外流，非成員也會被 RLS 拒絕並顯示 404（不洩漏資源是否存在）。
- 全站 `noindex`，`robots.txt` 全面 `Disallow`。
- 不存在的路由顯示自訂 404；權限不足統一顯示 404，未登入導向 `/login?next=`（`src/proxy.ts`；頁面與 Server Action 內再以 `getUser()` 檢查成員身分）。
- `/visits/[visitId]`、`/rides/[rideId]` 放在路由群組 `(app-deferred)`（網址不變）：這兩頁的參數無法在建置時產生，導覽列需包在 Suspense 才能讀取目前路徑（D-61 實作結果 4）。
