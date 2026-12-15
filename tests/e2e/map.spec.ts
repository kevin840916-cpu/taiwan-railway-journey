// 探索地圖（驗收 3-1、3-2、3-3、3-4、3-6、3-7、3-9；3B 路段線型 3-10）。
// OpenFreeMap 由 fixtures 攔截：所有測試都在「底圖無法載入」的情況下執行，鐵道圖層必須照常顯示。
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { DESKTOP, MOBILE } from "./pages";

const mapRoot = "[data-map-ready]";

async function openMap(page: Page, query = "") {
  await page.goto(`/map${query}`);
  await expect(page.locator(mapRoot)).toHaveAttribute("data-map-ready", "true", {
    timeout: 30_000,
  });
}

test.describe("桌面", () => {
  test.use({ viewport: DESKTOP });

  test("3-7 底圖無法載入：顯示提示，鐵道圖層照常繪製", async ({ page }) => {
    await openMap(page);
    await expect(page.locator(mapRoot)).toHaveAttribute("data-basemap-error", "true");
    await expect(page.getByRole("status").filter({ hasText: "底圖暫時無法載入" })).toBeVisible();
    await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible();
  });

  test("3-10 路段線型載入後改畫實際走向，不再顯示「路線為示意」", async ({ page }) => {
    const geometry = page.waitForResponse((r) =>
      /\/data\/rail-geometry-[0-9a-f]{8}\.json$/.test(r.url()),
    );
    await openMap(page);
    expect((await geometry).status()).toBe(200);
    await expect(page.locator(mapRoot)).toHaveAttribute("data-geometry", "loaded");
    await expect(page.getByText("路線為示意")).toHaveCount(0);
    await expect(page.getByText("虛線路段為示意")).toHaveCount(0);
  });

  test("3-10 線型檔無法取得時，維持直線並標示「路線為示意」", async ({ page }) => {
    await page.route(/\/data\/rail-geometry-[0-9a-f]{8}\.json$/, (route) => route.abort());
    await openMap(page);
    await expect(page.locator(mapRoot)).toHaveAttribute("data-geometry", "failed");
    await expect(page.getByText("路線為示意")).toBeVisible();
    await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible();
  });

  test("3-2 搜尋：臺／台相同，鍵盤選擇後開啟車站面板", async ({ page }) => {
    await openMap(page);
    const box = page.getByRole("combobox", { name: /搜尋車站/ });
    await box.fill("台東");
    await expect(page.getByRole("option").first()).toContainText("臺東");
    await box.press("Enter");
    const panel = page.getByRole("complementary", { name: "車站資訊" });
    await expect(panel).toContainText("臺東");
    await expect(panel.getByRole("button", { name: "登記造訪" })).toBeVisible();
    await expect(page).toHaveURL(/station=tra-/);
  });

  test("3-2 用舊站名搜尋，結果標示「舊名：○○」", async ({ page }) => {
    await openMap(page);
    await page.getByRole("combobox", { name: /搜尋車站/ }).fill("西子灣");
    const option = page.getByRole("option").first();
    await expect(option).toContainText("哈瑪星");
    await expect(option).toContainText("舊名：西子灣");
  });

  test("3-4 轉乘群組：面板列出各系統車站，各自連到車站頁", async ({ page }) => {
    await openMap(page, "?station=tra-1020");
    const panel = page.getByRole("complementary", { name: "車站資訊" });
    await expect(panel).toContainText("轉乘群組：4 座車站");
    for (const sys of ["臺鐵", "台灣高鐵", "台北捷運", "新北捷運"]) {
      await expect(panel.getByRole("link", { name: `查看板橋（${sys}）車站頁` })).toBeVisible();
    }
  });

  test("3-1 圖層：關閉系統後地圖與搜尋都不再包含該系統，網址可保存單一系統", async ({ page }) => {
    await openMap(page);
    await page.getByRole("button", { name: "圖層" }).click();
    const layers = page.getByRole("complementary", { name: "圖層" });
    await layers.getByRole("switch", { name: /台灣高鐵/ }).click();
    await expect(page.locator(mapRoot)).toHaveAttribute("data-hidden-systems", "thsr");
    await page.getByRole("combobox", { name: /搜尋車站/ }).fill("左營");
    await expect(page.getByRole("option").filter({ hasText: "台灣高鐵" })).toHaveCount(0);

    await openMap(page, "?system=krtc");
    const hidden = await page.locator(mapRoot).getAttribute("data-hidden-systems");
    expect(hidden?.split(",")).not.toContain("krtc");
    expect(hidden?.split(",")).toContain("tra");
  });

  test("3-9 貓咪圖層：開關與空白狀態，不改變車站資訊", async ({ page }) => {
    await openMap(page);
    await page.getByRole("button", { name: "圖層" }).click();
    await page.getByRole("switch", { name: /貓咪/ }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "目前沒有貓咪相遇紀錄" }),
    ).toBeVisible();
    await expect(page).toHaveURL(/layer=cats/);
  });

  test("3-3 附近車站：允許定位時依距離列出，座標不送出；BR-03 選站不會自動建立造訪", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["geolocation"]);
    await context.setGeolocation({ latitude: 25.0478, longitude: 121.5171 }); // 臺北車站附近
    const sent: string[] = [];
    const writes: string[] = [];
    page.on("request", (r) => {
      if (/25\.04|121\.51/.test(r.url() + (r.postData() ?? ""))) sent.push(r.url());
      if (r.method() !== "GET" && r.method() !== "HEAD") writes.push(r.url());
    });
    await openMap(page);
    await page.getByRole("button", { name: "附近車站" }).click();
    const panel = page.getByRole("complementary", { name: "附近車站" });
    await expect(panel.getByRole("button", { name: /公尺/ }).first()).toBeVisible();
    await expect(panel).toContainText("臺北");
    // BR-03：定位與選站只開啟車站資訊，必須由使用者按「登記造訪」才會建立紀錄
    await panel.getByRole("button", { name: /公尺/ }).first().click();
    const station = page.getByRole("complementary", { name: "車站資訊" });
    await expect(station.getByRole("button", { name: "登記造訪" }).first()).toBeVisible();
    expect(sent).toEqual([]);
    expect(writes).toEqual([]);
  });

  test("3-3 附近車站：拒絕定位時說明可改用搜尋", async ({ page, context }) => {
    await context.clearPermissions();
    await openMap(page);
    await page.getByRole("button", { name: "附近車站" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "沒有定位權限" })).toContainText(
      "改用上方的搜尋",
    );
  });

  test("3-6 列表檢視：鍵盤可選擇車站，axe 無嚴重問題", async ({ page }) => {
    await openMap(page);
    await page.getByRole("button", { name: "列表檢視" }).click();
    await expect(page.getByRole("heading", { name: "車站列表" })).toBeVisible();
    const target = page.getByRole("button", { name: "嘉義" }).first();
    await target.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("complementary", { name: "車站資訊" })).toContainText("嘉義");

    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    const severe = results.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical",
    );
    expect(severe.map((v) => `${v.id}：${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);
  });
});

test.describe("手機", () => {
  test.use({ viewport: MOBILE, hasTouch: true, isMobile: true });

  test("車站面板以底部面板顯示，主要按鈕 ≥ 44px", async ({ page }) => {
    await openMap(page, "?station=thsr-zuoying");
    const panel = page.getByRole("complementary", { name: "車站資訊" });
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    expect(box!.y).toBeGreaterThan(MOBILE.height / 3);
    for (const name of ["附近車站", "圖層", "列表檢視"]) {
      const b = await page.getByRole("button", { name }).boundingBox();
      expect(b!.width).toBeGreaterThanOrEqual(44);
      expect(b!.height).toBeGreaterThanOrEqual(44);
    }
  });
});
