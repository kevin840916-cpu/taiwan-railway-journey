import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;

/**
 * E2E 以正式建置（next build && next start）執行，與實際部署行為一致。
 * 執行前須先 `npm run build`（npm run test:e2e 已包含）。
 * 追蹤預設關閉以節省 CI 資源；除錯時改用 --trace on。
 *
 * Phase 4 起需要本機 Supabase（含收信測試服務 Mailpit）：先 `npx supabase start`、載入鐵道主資料、
 * `npm run bootstrap:owner` 建立測試帳號，並設定 SUPABASE_URL、SUPABASE_PUBLISHABLE_KEY、
 * SUPABASE_SECRET_KEY（步驟見 docs/ARCHITECTURE.md）。setup 專案以驗證碼登入一次，其餘測試共用 Session。
 */
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "off",
    locale: "zh-TW",
    timezoneId: "Asia/Taipei",
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts$/ },
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], storageState: "tests/e2e/.auth/owner.json" },
      dependencies: ["setup"],
    },
  ],
  webServer: {
    command: `npx next start -p ${PORT} -H 127.0.0.1`,
    url: `http://127.0.0.1:${PORT}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
