import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { DESKTOP, MOBILE } from "./pages";

// D-34：介面中文使用裝置內建黑體，只下載 Inter 與回憶模式標題的 Noto Serif TC。
// 首屏字型傳輸量目標 ≤ 300KB（DESIGN_SYSTEM §3）。
const FONT_BUDGET_BYTES = 300 * 1024;

async function loadAndMeasureFonts(page: Page, path: string) {
  const sizes: number[] = [];
  page.on("requestfinished", async (req) => {
    if (req.url().endsWith(".woff2")) {
      sizes.push((await req.sizes()).responseBodySize);
    }
  });
  await page.goto(path, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  return sizes.reduce((a, b) => a + b, 0);
}

test.describe("字型（D-34）", () => {
  test.use({ viewport: MOBILE });

  test("不宣告中文黑體網頁字型（Noto Sans TC）", async ({ page }) => {
    await page.goto("/map");
    const families = await page.evaluate(() => [...document.fonts].map((f) => f.family));
    expect(families.some((f) => f.includes("Noto Sans TC"))).toBe(false);
  });

  for (const [label, viewport, path] of [
    ["手機", MOBILE, "/map"],
    ["手機", MOBILE, "/trips"],
    ["桌面", DESKTOP, "/map"],
  ] as const) {
    test(`${label} ${path} 首屏字型傳輸量 ≤ 300KB`, async ({ page }) => {
      await page.setViewportSize(viewport);
      const bytes = await loadAndMeasureFonts(page, path);
      expect(bytes).toBeLessThanOrEqual(FONT_BUDGET_BYTES);
    });
  }

  test("回憶模式標題使用 Noto Serif TC", async ({ page }) => {
    await page.goto("/trips");
    const family = await page
      .getByRole("heading", { level: 1 })
      .evaluate((el) => getComputedStyle(el).fontFamily);
    expect(family).toMatch(/^"?Noto Serif TC/);
  });
});
