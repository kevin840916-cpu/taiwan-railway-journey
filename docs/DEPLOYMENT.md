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
   - **Region**：建議 `Northeast Asia (Tokyo)`（離台灣最近）。
   - **Database Password**：產生一組強密碼，**存在你自己的密碼管理工具**，不要貼到任何對話或檔案。
3. 建好後確認帳單頁（Organization → Billing）顯示 Free、沒有綁卡。

> Free 方案注意：連續 7 天沒有任何請求會**暫停專案**（不收費，資料保留，到後台按 Restore 恢復）；**沒有自動備份**（見 D-17）。

## 2. 登入與信件設定（Authentication）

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

### 2.1 寄信限制（重要，需要你決定）

Supabase 內建寄信服務（官方文件，2026-12-15 查證）：

- **只會寄給專案團隊成員的 Email**，其他地址會被拒絕（`Email address not authorized`）。
- 每小時最多 **2 封**，所有方案都一樣。

所以另一半若不是 Supabase 團隊成員，**收不到驗證碼，無法登入**。三種免費做法見 [DECISIONS.md](./DECISIONS.md) 的 D-62，決定後再照對應步驟設定。

## 3. 資料公開設定（Data API）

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

> 本 repo 是**公開的**：工作流程執行紀錄所有人都看得到。所以 Email、名字都放在 Secret（GitHub 會自動遮蔽），工作流程不接受任何輸入欄位，也不印出私人資料。

### 4.3 執行工作流程

GitHub repo → **Actions**：

1. **套用資料庫（Supabase）** → Run workflow：
   - 先**不勾選**「實際套用」執行一次：只預覽，紀錄中列出將套用的 migration。
   - 確認無誤後**勾選**「實際套用」再執行：套用 migration，並在資料庫沒有車站時載入鐵道主資料。結尾印出車站、路線、路段數量（應為 548 站、33 條路線、549 段）。
   - 可重複執行：已套用的 migration 不會重跑；已有車站時不會覆蓋。
2. **建立第一位使用者（Supabase）** → Run workflow：建立你的帳號與共享空間；可重複執行。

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
3. Environment Variables（三個都**不要**加 `NEXT_PUBLIC_` 前綴）：`SUPABASE_URL`、`SUPABASE_PUBLISHABLE_KEY`、`SUPABASE_SECRET_KEY`。
4. Deploy。完成後把 Supabase 的 Site URL（§2）改成 Vercel 網址。
5. 以 Email 驗證碼登入 → 設定 → 邀請成員 → 把邀請連結私下傳給另一半。
6. 兩人各在手機上實測快速解鎖 3 次並記錄秒數（驗收 4-7）。

> 正式環境只放真實資料，不放任何測試資料（A-13）。之後每次合併到 `main`，Vercel 會自動重新部署；資料庫有新 migration 時，再手動執行一次 §4.3 的「套用資料庫」。
