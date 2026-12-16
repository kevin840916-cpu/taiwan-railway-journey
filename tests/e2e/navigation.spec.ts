import { expect, test } from "./fixtures";
import { ALL_PAGES, DESKTOP, MAIN_PAGES, MOBILE, TABLET } from "./pages";

const bottomNav = "nav[aria-label='主要導覽'].fixed";
const sideNav = "nav[aria-label='主要導覽'][data-expanded]";

test("首頁 / 導向 /map", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/map$/);
});

test.describe("手機 390px（驗收 1-3、1-5）", () => {
  test.use({ viewport: MOBILE, hasTouch: true, isMobile: true });

  test("顯示底部五格導覽，隱藏側邊導覽", async ({ page }) => {
    await page.goto("/map");
    const nav = page.locator(bottomNav);
    await expect(nav).toBeVisible();
    await expect(nav.getByRole("link")).toHaveCount(5);
    await expect(page.locator(sideNav)).toBeHidden();
  });

  test("底部導覽每格點擊區域 ≥ 44×44px", async ({ page }) => {
    await page.goto("/map");
    const links = page.locator(bottomNav).getByRole("link");
    for (let i = 0; i < 5; i++) {
      const box = await links.nth(i).boundingBox();
      expect(box, `第 ${i + 1} 格`).not.toBeNull();
      expect(box!.width).toBeGreaterThanOrEqual(44);
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }
  });

  test("底部導覽文字不折行（13px 導覽字級生效）", async ({ page }) => {
    await page.goto("/map");
    const labels = page.locator(`${bottomNav} a > span:last-child`);
    for (let i = 0; i < 5; i++) {
      const info = await labels.nth(i).evaluate((el) => ({
        size: getComputedStyle(el.parentElement!).fontSize,
        height: el.getBoundingClientRect().height,
      }));
      expect(info.size).toBe("13px");
      expect(info.height, `第 ${i + 1} 格`).toBeLessThanOrEqual(20);
    }
  });

  test("使用者選單按鈕 ≥ 44×44px，且可開啟設定", async ({ page }) => {
    await page.goto("/map");
    const btn = page.getByRole("button", { name: "使用者選單" }).first();
    const box = await btn.boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
    await btn.click();
    await page.getByRole("menuitem", { name: "設定" }).click();
    await expect(page).toHaveURL(/\/settings$/);
  });

  test("點擊導覽切換頁面並標示目前頁", async ({ page }) => {
    await page.goto("/map");
    for (const p of MAIN_PAGES) {
      await page.locator(bottomNav).getByRole("link", { name: p.title }).click();
      await expect(page).toHaveURL(new RegExp(`${p.path}$`));
      await expect(page.getByRole("heading", { level: 1, name: p.title })).toBeVisible();
      await expect(page.locator(bottomNav).getByRole("link", { name: p.title })).toHaveAttribute(
        "aria-current",
        "page",
      );
    }
  });

  test("內容不被底部導覽遮住（主要區域保留導覽高度）", async ({ page }) => {
    await page.goto("/trips");
    const padding = await page
      .locator("#main-content")
      .evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom));
    const navHeight = await page
      .locator(bottomNav)
      .evaluate((el) => el.getBoundingClientRect().height);
    expect(padding).toBeGreaterThanOrEqual(navHeight - 1);
  });
});

test.describe("平板 820px", () => {
  test.use({ viewport: TABLET });

  test("顯示收合的側邊圖示列（72px），隱藏底部導覽", async ({ page }) => {
    await page.goto("/map");
    const nav = page.locator(sideNav);
    await expect(nav).toBeVisible();
    expect((await nav.boundingBox())!.width).toBeCloseTo(72, 0);
    await expect(page.locator(bottomNav)).toBeHidden();
  });
});

test.describe("桌面 1280px（驗收 1-3）", () => {
  test.use({ viewport: DESKTOP });

  test("顯示左側導覽（240px），隱藏底部導覽", async ({ page }) => {
    await page.goto("/map");
    const nav = page.locator(sideNav);
    await expect(nav).toBeVisible();
    expect((await nav.boundingBox())!.width).toBeCloseTo(240, 0);
    await expect(nav.getByRole("link", { name: "探索地圖" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(page.locator(bottomNav)).toBeHidden();
  });

  test("可收合為 72px，重新整理後保留偏好", async ({ page }) => {
    await page.goto("/map");
    const nav = page.locator(sideNav);
    await page.getByRole("button", { name: "收合導覽列" }).click();
    await expect(nav).toHaveAttribute("data-expanded", "false");
    expect((await nav.boundingBox())!.width).toBeCloseTo(72, 0);
    await page.reload();
    await expect(nav).toHaveAttribute("data-expanded", "false");
    await page.getByRole("button", { name: "收合導覽列" }).click();
    await expect(nav).toHaveAttribute("data-expanded", "true");
  });
});

// Phase 3A 起 /lines 顯示由匯出資料計算的路線數與車站數（rail-pages.spec.ts 逐一比對 manifest），
// 不再是空白頁殼，所以不套用「不得出現數字」的檢查。
const DATA_BACKED_PAGES = new Set<string>(["/lines"]);

test.describe("頁面殼（驗收 1-4）", () => {
  for (const p of ALL_PAGES) {
    test(`${p.path} 顯示標題、模式與內容區塊`, async ({ page }) => {
      await page.goto(p.path);
      await expect(page).toHaveTitle(`${p.title}｜我們的鐵道日記`);
      await expect(page.getByRole("heading", { level: 1, name: p.title })).toBeVisible();
      await expect(page.locator(`[data-mode="${p.mode}"]`).first()).toBeVisible();
      // 空白狀態區塊存在；頁面不得出現統計數字（Phase 編號除外）
      await expect(page.locator("#main-content section").first()).toBeVisible();
      if (DATA_BACKED_PAGES.has(p.path)) return;
      const text = (await page.locator("#main-content").innerText()).replace(
        /Phase \d(～\d)?/g,
        "",
      );
      expect(text).not.toMatch(/\d/);
    });
  }
});

test.describe("鍵盤操作（驗收 1-6）", () => {
  test.use({ viewport: DESKTOP });

  test("第一個 Tab 是「跳至主要內容」，可跳到主要區域", async ({ page }) => {
    await page.goto("/lines");
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "跳至主要內容" });
    await expect(skip).toBeFocused();
    await expect(skip).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page.locator("#main-content")).toBeFocused();
  });

  test("導覽連結取得焦點時有可見的焦點環", async ({ page }) => {
    await page.goto("/lines");
    await page.keyboard.press("Tab"); // 跳至主要內容
    await page.keyboard.press("Tab"); // 「＋ 紀錄」（D-37）
    await expect(page.getByRole("button", { name: "新增紀錄" })).toBeFocused();
    await page.keyboard.press("Tab"); // 第一個導覽連結
    const focused = page.locator(":focus");
    await expect(focused).toHaveAttribute("href", "/map");
    const outline = await focused.evaluate((el) => {
      const s = getComputedStyle(el);
      return { style: s.outlineStyle, width: parseFloat(s.outlineWidth) };
    });
    expect(outline.style).not.toBe("none");
    expect(outline.width).toBeGreaterThanOrEqual(2);
  });

  test("可用鍵盤開啟使用者選單並進入設定", async ({ page }) => {
    await page.goto("/map");
    await page.getByRole("button", { name: "使用者選單" }).focus();
    await page.keyboard.press("Enter");
    // 開啟後焦點會在選單內（選單本身或第一項，依 Radix 行為），以方向鍵移到「設定」
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("menuitem", { name: "設定" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/settings$/);
  });
});

test.describe("減少動畫（驗收 1-8）", () => {
  test.use({ viewport: MOBILE, reducedMotion: "reduce" });

  test("偏好減少動畫時，轉場時間趨近 0", async ({ page }) => {
    await page.goto("/map");
    const duration = await page
      .locator(bottomNav)
      .getByRole("link")
      .first()
      .evaluate((el) => getComputedStyle(el).transitionDuration);
    const seconds = Math.max(...duration.split(",").map((d) => parseFloat(d)));
    expect(seconds).toBeLessThanOrEqual(0.0001);
  });
});

test.describe("安全區域（驗收 1-9）", () => {
  test.use({ viewport: MOBILE, isMobile: true, hasTouch: true });

  // Chromium 無法模擬 iPhone 的實際安全區域數值，此處驗證設定是否正確套用；
  // 實機（iPhone Safari）目視檢查列為人工驗收項目。
  test("viewport-fit=cover，底部導覽套用 safe-area 內距（無瀏海時退回 12px）", async ({ page }) => {
    await page.goto("/map");
    await expect(page.locator('meta[name="viewport"]')).toHaveAttribute(
      "content",
      /viewport-fit=cover/,
    );
    const nav = page.locator(bottomNav);
    await expect(nav).toHaveClass(/safe-area-inset-bottom/);
    const pb = await nav.evaluate((el) => getComputedStyle(el).paddingBottom);
    expect(pb).toBe("12px");
  });
});

test.describe("其他路由", () => {
  test("/api/health 回應 ok", async ({ request }) => {
    const res = await request.get("/api/health");
    expect(res.ok()).toBe(true);
    expect(await res.json()).toEqual({ status: "ok" });
  });

  test("robots.txt 禁止索引", async ({ request }) => {
    const body = await (await request.get("/robots.txt")).text();
    expect(body).toMatch(/Disallow: \//);
  });

  test("頁面設定 noindex", async ({ page }) => {
    await page.goto("/map");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  });

  test("不存在的頁面顯示 404", async ({ page }) => {
    const res = await page.goto("/no-such-page");
    expect(res?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "找不到這一站" })).toBeVisible();
  });

  test("/design 在正式建置回 404", async ({ page }) => {
    const res = await page.goto("/design");
    expect(res?.status()).toBe(404);
  });
});
