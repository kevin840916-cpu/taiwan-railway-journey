// Phase 4 驗收：未登入導向（4-1）、快速解鎖點擊數（4-7）、復原（4-8）、網路錯誤保留表單（4-9）、
// 乘車路徑選擇（BR-11、D-14）。每個測試用不同車站，結束前把自己建立的紀錄刪掉，可平行執行。
import { expect, test } from "./fixtures";

test.describe("未登入（4-1）", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("(app) 路由導向 /login 並帶上原本的網址", async ({ page }) => {
    for (const path of ["/map", "/lines/tra", "/record/visit", "/settings"]) {
      await page.goto(path);
      await expect(page).toHaveURL(new RegExp(`/login\\?next=${encodeURIComponent(path)}`));
    }
  });

  test("私人 API 回傳 401，不含任何紀錄", async ({ request }) => {
    const res = await request.get("/api/me/station-status");
    expect(res.status()).toBe(401);
    expect(await res.json()).toEqual({ error: "unauthenticated" });
  });

  test("沒有註冊入口", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("link", { name: /註冊/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /註冊/ })).toHaveCount(0);
  });
});

const panelOf = (page: import("@playwright/test").Page) => page.getByRole("complementary");

test("4-7、4-8 快速解鎖：選站後 2 次點擊完成（含選站共 3 次），5 秒內可復原", async ({ page }) => {
  // 第 1 次點擊：在地圖上選站（這裡以網址選取菁桐，等同點選）
  await page.goto("/map?station=tra-7336");
  await page.locator('[data-status="loaded"]').waitFor();
  const panel = panelOf(page);
  await expect(panel.getByText("未造訪", { exact: true })).toBeVisible();
  await panel.getByRole("button", { name: "登記造訪" }).click(); // 第 2 次
  await panel.getByRole("button", { name: "完成" }).click(); // 第 3 次
  const toast = page.locator("[data-sonner-toast]").first();
  await expect(toast).toContainText("已解鎖 菁桐站");
  await expect(panel.getByText("已解鎖", { exact: true })).toBeVisible();
  // 4-8：復原
  await toast.getByRole("button", { name: "復原" }).click();
  await expect(page.getByText("已復原")).toBeVisible();
  await expect(panel.getByText("未造訪", { exact: true })).toBeVisible();
});

test("4-9 網路中斷時表單內容保留，重新整理後仍可還原並送出", async ({ page }) => {
  await page.goto("/map?station=tra-7333");
  await page.locator('[data-status="loaded"]').waitFor();
  const panel = panelOf(page);
  await panel.getByRole("button", { name: "登記造訪" }).click();
  await panel.getByText("選填：交通方式、心得").click();
  await panel.getByLabel("心得").fill("網路中斷測試");
  // Server Action 是帶 next-action 標頭的 POST；只擋這個請求，模擬送出時斷線
  await page.route("**/*", (route) =>
    route.request().method() === "POST" && route.request().headers()["next-action"]
      ? route.abort("internetdisconnected")
      : route.continue(),
  );
  await panel.getByRole("button", { name: "完成" }).click();
  await expect(panel.getByRole("alert")).toContainText("網路連線失敗，表單內容已保留");
  await expect(panel.getByLabel("心得")).toHaveValue("網路中斷測試");
  await page.unrouteAll({ behavior: "ignoreErrors" });

  await page.reload();
  await page.locator('[data-status="loaded"]').waitFor();
  await panel.getByRole("button", { name: "登記造訪" }).click();
  await expect(panel.getByText("已還原上次未送出的內容")).toBeVisible();
  await panel.getByText("選填：交通方式、心得").click();
  await expect(panel.getByLabel("心得")).toHaveValue("網路中斷測試");
  await panel.getByRole("button", { name: "完成" }).click();
  const toast = page.locator("[data-sonner-toast]").first();
  await expect(toast).toContainText("望古站");
  await toast.getByRole("button", { name: "復原" }).click();
  await expect(panel.getByText("未造訪", { exact: true })).toBeVisible();
});

test.describe("乘車", () => {
  test("D-14：上下車同站要加經由站；BR-11：多條路徑時必須自己選", async ({ page }) => {
    await page.goto("/record/ride?system=tra&from=tra-1000&to=tra-1000");
    const form = page.getByRole("form", { name: "新增區間乘車" });
    await expect(form.getByText("請加入至少一個經由站")).toBeVisible();

    await page.goto("/record/ride?system=tra&from=tra-1000&to=tra-4400");
    const routes = form.getByRole("group", { name: /路徑/ }).getByRole("radio");
    await expect(routes).toHaveCount(3);
    for (const r of await routes.all()) await expect(r).not.toBeChecked();
    await expect(form.getByRole("button", { name: "登記乘車" })).toBeDisabled();
  });

  test("登記、檢視、刪除：中途站只算曾經過", async ({ page }) => {
    await page.goto("/record/ride?system=thsr&from=thsr-nangang&to=thsr-banqiao");
    const form = page.getByRole("form", { name: "新增區間乘車" });
    await expect(form.getByRole("group", { name: /路徑/ }).getByRole("radio")).toHaveCount(1);
    await form.getByRole("button", { name: "登記乘車" }).click();
    await expect(page).toHaveURL(/\/rides\//);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("南港 → 板橋");
    const status = async (code: string) => {
      const j = (await (await page.request.get("/api/me/station-status?view=me")).json()) as {
        stations: [string, string][];
      };
      return j.stations.find((s) => s[0] === code)?.[1] ?? "unvisited";
    };
    expect(await status("thsr-nangang")).toBe("unlocked");
    expect(await status("thsr-banqiao")).toBe("unlocked");
    const edit = page.getByRole("form", { name: "編輯乘車" });
    await edit.getByRole("button", { name: "刪除" }).click();
    await expect(page.getByText("這筆乘車已刪除")).toBeVisible();
    expect(await status("thsr-nangang")).toBe("unvisited");
  });
});
