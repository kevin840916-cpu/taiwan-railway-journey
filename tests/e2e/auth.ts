// E2E 登入輔助：走正式的 Email 驗證碼流程，驗證碼從本機 Supabase 的收信測試服務 Mailpit 讀取。
// 不使用任何示範登入或繞過機制（CLAUDE.md §3）。測試帳號由 npm run bootstrap:owner 在本機建立。
import type { Page } from "@playwright/test";

export const MAILPIT_URL = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";
export const OWNER_EMAIL = process.env.E2E_OWNER_EMAIL ?? "owner@example.test";
export const AUTH_FILE = "tests/e2e/.auth/owner.json";

type MailList = { messages?: { ID: string; Created: string }[] };

/** 等待寄給 to、且在 after 之後收到的信，回傳信中的 6 位數驗證碼。 */
export async function waitForCode(to: string, after: number): Promise<string> {
  for (let i = 0; i < 40; i++) {
    const res = await fetch(`${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`);
    const list = (await res.json()) as MailList;
    const msg = list.messages?.find((m) => new Date(m.Created).getTime() > after);
    if (msg) {
      const full = (await (await fetch(`${MAILPIT_URL}/api/v1/message/${msg.ID}`)).json()) as {
        Text?: string;
        HTML?: string;
      };
      const code = /\b(\d{6})\b/.exec(full.Text ?? full.HTML ?? "");
      if (code) return code[1]!;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`沒有收到寄給 ${to} 的驗證碼信（Mailpit：${MAILPIT_URL}）`);
}

/** 從 /login 以驗證碼登入；回傳後已在登入後的頁面。 */
export async function loginWithCode(page: Page, email = OWNER_EMAIL, next?: string) {
  await page.goto(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
  const sentAfter = Date.now() - 2000;
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "寄送驗證碼" }).click();
  await page.getByLabel("6 位數驗證碼").fill(await waitForCode(email, sentAfter));
  await page.getByRole("button", { name: "登入" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
}
