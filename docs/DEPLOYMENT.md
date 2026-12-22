# 上線步驟（DEPLOYMENT）

> Phase 4 起的正式環境建立與更新方式（D-61）。**所有步驟都由使用者本人在各服務後台操作**；Claude 不建立帳號、不碰任何金鑰，也看不到 Secret 的內容。
> 全部使用免費方案，不綁信用卡（零付費原則 D-46）。任何頁面要求付款資訊就停下，回報後再決定。

## 總覽

```mermaid
flowchart LR
    U[使用者] -->|1. 建立專案、設定| SB[(Supabase Free)]
    U -->|2. 設定 Secrets| GH[GitHub Actions]
    GH -->|3. 套用資料庫（手動執行）| SB
    GH -->|4. 建立第一位使用者（手動執行）| SB
    U -->|5. 第二個停止點：確認後才部署| V[Vercel Hobby]
    V -->|伺服器端讀寫| SB
```

| 階段 | 做什麼 | 誰做 |
|---|---|---|
| 第一個停止點（本文件 §1～§4） | 建立 Supabase 專案、設定登入與信件、設定 GitHub Secrets、執行兩個工作流程 | 使用者 |
| 第二個停止點（§5） | 部署 Vercel、邀請另一半、兩人實測快速解鎖（驗收 4-7） | 使用者確認後才進行 |

---

## 1. 建立 Supabase 專案（Free）

1. 到 <https://supabase.com/dashboard> 登入（可用 GitHub 帳號），建立 Organization 時選 **Free** 方案。
2. 建立專案：
   - **Region**：亞洲區域即可，`Northeast Asia (Tokyo)` 或 `Southeast Asia (Singapore)` 都可以。本專案實際建立在 **Singapore（`ap-southeast-1`）**（2026-12-22）；兩人使用感受不到差異，不需重建。§5 的 Vercel 函式區域要設在同一地（`sin1`）。
   - **Database Password**：產生一組強密碼，**存在你自己的密碼管理工具**，不要貼到任何對話或檔案。
3. 建好後確認帳單頁（Organization → Billing）顯示 Free、沒有綁卡。

> Free 方案注意：連續 7 天沒有任何請求會**暫停專案**（不收費，資料保留，到後台按 Restore 恢復）；**沒有自動備份**（見 D-17）。

## 2. 登入與信件設定（Authentication）

> **先做 §2.1（Gmail 寄信），再改信件範本。** Supabase 官方文件（auth-email-templates，2026-12-22 查證）：2026 年 6 月 3 日以後建立的 Free 專案，在使用內建寄信服務時**不能修改信件範本**，要先設定自訂 SMTP。
>
> 後台選單名稱常改版，找不到時直接開網址（`<ref>` 是瀏覽器網址列 `/project/` 後面那串專案代碼；要先點進專案，停在組織首頁時網址不會有效）：
> - 寄信設定：`https://supabase.com/dashboard/project/<ref>/auth/smtp`
> - 信件範本：`https://supabase.com/dashboard/project/<ref>/auth/templates`
> - 登入方式：`https://supabase.com/dashboard/project/<ref>/auth/providers`

| 位置 | 設定 | 原因 |
|---|---|---|
| Authentication → Sign In / Providers → **Allow new users to sign up** | **關閉** | 只能經邀請加入（D-20、驗收 4-5） |
| 同頁 Email provider | 保持啟用；**Email OTP Length** = `6`；OTP 有效時間保持 3600 秒 | 6 位數驗證碼 |
| Authentication → Emails → Templates → **Magic link or OTP** | 主旨與內容改成下方範本 | 只寄驗證碼，不寄登入連結 |
| 同頁 **Confirm sign up** | 也改成下方範本 | 官方文件：兩個範本都要放 `{{ .Token }}`；任何一個還留著連結，就能點連結登入 |
| Authentication → URL Configuration → **Site URL** | 第二個停止點部署後改成 Vercel 網址 | 信件不含連結，暫時不影響 |

信件範本（與 `supabase/templates/otp.html` 相同，本機測試也用這份）：

- 主旨：`我們的鐵道日記：登入驗證碼`
- 內容：直接複製 [`supabase/templates/otp.html`](../supabase/templates/otp.html) 全文。

### 2.1 用 Gmail 寄驗證碼（D-62，最先做）

Supabase 內建寄信服務只寄給專案團隊成員、每小時 2 封，另一半會收不到驗證碼。使用者 2026-12-16 決定改用自己的 Gmail 寄信（官方文件查證見 D-62）。

**A. 在 Google 帳號產生應用程式密碼**

1. 到 <https://myaccount.google.com/security> 確認「兩步驟驗證」已開啟（應用程式密碼只有開啟兩步驟驗證的帳號能用）。
2. 到 <https://myaccount.google.com/apppasswords> 建立應用程式密碼，名稱填「鐵道日記 Supabase」。
3. Google 會顯示一組 16 個字元的密碼：**只複製到下一步的 Supabase 欄位**，不要存進 GitHub、不要貼到任何對話或檔案。
   - 看不到這個選項時：帳號可能只用安全金鑰做兩步驟驗證、開啟了進階保護，或是公司學校帳號。請告訴 Claude，改用 D-62 的其他做法。
   - **之後改 Google 密碼，這組應用程式密碼會自動失效**，驗證碼信會寄不出去；屆時重做本步驟並更新 Supabase 設定。

**B. 在 Supabase 設定 SMTP**

Authentication → Emails → **SMTP Settings**（網址 `…/project/<ref>/auth/smtp`），開啟 Enable custom SMTP：

| 欄位 | 填入 |
|---|---|
| Sender email | 你的 Gmail 地址（必須與下方 Username 相同） |
| Sender name | `我們的鐵道日記` |
| Host | `smtp.gmail.com` |
| Port | `465` |
| Username | 你的 Gmail 地址 |
| Password | 步驟 A 的應用程式密碼 |

填入 Host 後頁面會出現黃色提示「Check your SMTP provider」（Gmail 是個人信箱，不是交易型寄信服務，信可能進垃圾信匣），這是已知風險（D-62），照常儲存即可。

儲存後，Supabase 的寄信上限變成每小時 30 封（Authentication → Rate Limits 可看到）。Gmail 本身一天約可寄 500 封，兩人使用遠低於上限。

> 驗證碼信由你的 Gmail 寄出，另一半第一次收信可能被分到垃圾信匣或「促銷內容」，請另一半找一下並標記為「非垃圾郵件」。實際寄信要到第二個停止點部署後才能測。

## 3. 資料公開設定（Data API）

> **時機：§4.3 的「套用資料庫」實際套用之後、「建立第一位使用者」之前。** `journal` 是由 migration 建立的，套用前清單裡只有 `public`、`graphql_public`（2026-12-22 實際畫面）。「建立第一位使用者」與網站都經由 Data API 存取 `journal`，沒公開會失敗。

1. Project Settings → **Data API** → Exposed schemas：加入 **`journal`**（保留預設的 `public`、`graphql_public`）。
   - 網站只從伺服器端讀寫 `journal`，每張表都有 RLS；`rail`、`ops` 不需要公開。
2. 不要開啟 Data API 的其他額外設定。

## 4. GitHub Secrets 與兩個工作流程

### 4.1 取得連線資訊（Supabase 後台）

| 要取得的值 | 位置 | 存到 |
|---|---|---|
| Project URL（`https://<ref>.supabase.co`） | Project Settings → Data API | GitHub Secret `SUPABASE_URL`；之後 Vercel 也要 |
| Publishable key（`sb_publishable_…`） | Project Settings → API Keys | 只有 Vercel 需要（§5） |
| Secret key（`sb_secret_…`） | Project Settings → API Keys | GitHub Secret `SUPABASE_SECRET_KEY`；之後 Vercel 也要 |
| **Session pooler** 連線字串 | 專案首頁上方 **Connect** → Connection String → Method 選 **Session pooler** | GitHub Secret `SUPABASE_DB_URL` |

- 連線字串一定要選 **Session pooler**（主機名稱是 `aws-…pooler.supabase.com`、埠 5432、使用者 `postgres.<ref>`）。GitHub Actions 只有 IPv4，Direct connection 是 IPv6，會連不上；工作流程會檢查並拒絕。
- 把字串中的 `[YOUR-PASSWORD]` 換成 §1 的資料庫密碼後再存。

### 4.2 設定 GitHub Secrets

GitHub repo → Settings → Secrets and variables → **Actions** → New repository secret：

| Secret 名稱 | 值 |
|---|---|
| `SUPABASE_DB_URL` | §4.1 的 Session pooler 連線字串（含密碼） |
| `SUPABASE_URL` | Project URL |
| `SUPABASE_SECRET_KEY` | Secret key |
| `OWNER_EMAIL` | 你自己登入用的 Email |
| `OWNER_NAME` | 你在網站上顯示的名字 |
| `WORKSPACE_NAME`（選填） | 共享空間名稱；不設定則為「我們的鐵道日記」 |
| `BACKUP_PASSPHRASE` | 備份加密密碼（至少 16 字元，建議用密碼管理工具產生）。**另存一份在你自己的密碼管理工具**：GitHub 存進去後就看不到，遺失就無法解開任何備份（§6） |

> 本 repo 是**公開的**：工作流程執行紀錄所有人都看得到。所以 Email、名字都放在 Secret（GitHub 會自動遮蔽），工作流程不接受任何輸入欄位，也不印出私人資料。

### 4.3 執行工作流程

GitHub repo → **Actions**：

1. **套用資料庫（Supabase）** → Run workflow：
   - 先**不勾選**「實際套用」執行一次：只預覽，紀錄中列出將套用的 migration。
   - 確認無誤後**勾選**「實際套用」再執行：套用 migration，並在資料庫沒有車站時載入鐵道主資料。結尾印出車站、路線、路段數量（應為 548 站、33 條路線、549 段）。
   - 可重複執行：已套用的 migration 不會重跑；已有車站時不會覆蓋。
2. 回到 Supabase 做 **§3**：Exposed schemas 加入 `journal`。同頁「Automatically expose new tables」保持**關閉**：migration 已逐表設定權限，不需要自動開放。
3. **建立第一位使用者（Supabase）** → Run workflow：建立你的帳號與共享空間；可重複執行。
4. **備份私人資料（Supabase）** → Run workflow：手動跑一次，確認備份可以產生（之後每週自動執行）。

完成後告訴 Claude，進入第二個停止點。

### 4.4 失敗時

| 訊息 | 原因與處理 |
|---|---|
| `尚未設定 GitHub Secret SUPABASE_DB_URL` | §4.2 未設定或名稱拼錯 |
| `必須是 Session pooler 連線字串` | 貼成 Direct connection，回 §4.1 改選 Session pooler |
| `password authentication failed` | 連線字串的密碼不對；可在 Database Settings 重設密碼後更新 Secret |
| `建立帳號失敗` | `SUPABASE_URL` 或 `SUPABASE_SECRET_KEY` 錯誤 |
| 其他 | 把紀錄中的錯誤訊息（不含任何密碼）告訴 Claude |

Migration 有錯時整支 migration 回復；鐵道主資料在單一交易內載入，失敗即全部回復。上線前資料庫可整個刪掉重建（沒有私人資料）；上線後只做向前相容的修改。

---

## 5. 部署到 Vercel（第二個停止點，確認後才做）

1. 到 <https://vercel.com/signup> 以 GitHub 帳號建立 **Hobby**（免費、非商業用途）帳號，不綁卡。
2. Add New → Project → 匯入 `taiwan-railway-journey`。Framework 自動偵測為 Next.js，其他設定不改。
   - 建好後到專案 Settings → Functions → **Function Regions**，改成 **Singapore（`sin1`）**，與 Supabase 同區（Vercel 官方文件：新專案預設在美國 `iad1`；Hobby 只能用一個區域）。
3. Environment Variables（三個都**不要**加 `NEXT_PUBLIC_` 前綴）：`SUPABASE_URL`、`SUPABASE_PUBLISHABLE_KEY`、`SUPABASE_SECRET_KEY`。
4. Deploy。完成後把 Supabase 的 Site URL（§2）改成 Vercel 網址。
5. 以 Email 驗證碼登入 → 設定 → 邀請成員 → 把邀請連結私下傳給另一半。
6. 兩人各在手機上實測快速解鎖 3 次並記錄秒數（驗收 4-7）。

> 正式環境只放真實資料，不放任何測試資料（A-13）。之後每次合併到 `main`，Vercel 會自動重新部署；資料庫有新 migration 時，再手動執行一次 §4.3 的「套用資料庫」。

---

## 6. 備份與還原（D-17）

**備份**（`.github/workflows/db-backup.yml`）：

- 每週一 02:37（台北時間）自動執行，也可在 Actions 頁手動執行。
- 匯出 `auth.users`、`auth.identities` 與 `journal` 全部資料（資料表結構由 migration 重建），用 `BACKUP_PASSPHRASE` 以 AES-256 加密後存成工作流程附件，**保留 90 天**（公開 repo 的上限）。
- 本 repo 是公開的，附件其他 GitHub 使用者也能下載，所以一定加密；沒有設定密碼時工作流程會失敗，不會上傳未加密檔。紀錄只印各表筆數，不印內容。
- 正式專案還沒建立（沒有 `SUPABASE_DB_URL`）時，排程會自動略過。
- **建議每月一次**：打開最近一次「備份私人資料」的執行頁 → Artifacts → 下載 → 存到你自己的雲端硬碟（下載的是 zip，裡面是加密檔）。超過 90 天的備份只剩你雲端硬碟的那份。

**還原**（`.github/workflows/db-restore.yml`，例如專案被刪除或資料毀損，需要重建時）：

1. 依 §1～§4.2 建立新的 Supabase 專案並更新 Secrets（`BACKUP_PASSPHRASE` 用原本那組）。
2. 執行「套用資料庫」（勾選實際套用）。**不要**執行「建立第一位使用者」。
3. 到要還原的那次「備份私人資料」執行頁，複製網址 `/actions/runs/` 後面的數字。
4. 執行「還原私人資料」，貼上那串數字。資料庫已有任何使用者或私人資料時會直接停止，不會覆蓋。
5. 比對還原紀錄最後的各表筆數與備份紀錄相同。兩人用原本的 Email 驗證碼登入即可。

> 90 天內的備份可直接用上面的步驟還原；只存在你雲端硬碟的較舊備份，請告訴 Claude 協助。
> 2026-12-16 已在容器內本機 Supabase 做過一次完整演練（匯出 → 加密 → 清空 → 還原 → 比對筆數與車站狀態 → 以驗證碼登入），見 ACCEPTANCE_TESTS Phase 4 驗收結果。Phase 7 仍要對正式專案做一次還原演練。
