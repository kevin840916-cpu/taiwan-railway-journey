// 登入一次並保存 Session，其餘測試共用（Playwright setup project）。
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { expect, test as setup } from "@playwright/test";
import { AUTH_FILE, loginWithCode } from "./auth";

setup("以 Email 驗證碼登入", async ({ page }) => {
  await loginWithCode(page);
  await expect(page).toHaveURL(/\/map/);
  mkdirSync(dirname(AUTH_FILE), { recursive: true });
  await page.context().storageState({ path: AUTH_FILE });
});
