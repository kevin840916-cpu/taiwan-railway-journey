// 驗收 2-11：資料來源頁顯示各來源授權與顯名文字（內容取自版控系統種子檔）。
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { DESKTOP, MOBILE } from "./pages";

const seed = JSON.parse(readFileSync("supabase/seed/system/data-sources.json", "utf8")) as {
  dataSources: { code: string; name: string; license: string; attributionText: string | null }[];
};

test("設定頁可進入資料來源頁", async ({ page }) => {
  await page.goto("/settings");
  await page.getByRole("link", { name: "鐵道資料來源與授權" }).click();
  await expect(page).toHaveURL(/\/settings\/data\/sources$/);
  await expect(page).toHaveTitle("資料來源與授權｜我們的鐵道日記");
});

test("每個資料來源都顯示授權與顯名文字", async ({ page }) => {
  await page.goto("/settings/data/sources");
  await expect(page.getByRole("heading", { level: 1, name: "資料來源與授權" })).toBeVisible();
  const items = page.locator("li[data-source]");
  await expect(items).toHaveCount(seed.dataSources.length);
  for (const s of seed.dataSources) {
    const item = page.locator(`li[data-source="${s.code}"]`);
    await expect(item.getByRole("heading", { level: 2 })).toContainText(s.name);
    await expect(item).toContainText(s.license);
    await expect(item).toContainText(s.attributionText ?? "尚未確認");
  }
});

test("OSM 顯名符合 ODbL，TDX 授權如實標示未確認", async ({ page }) => {
  await page.goto("/settings/data/sources");
  await expect(page.locator('li[data-source="osm"]')).toContainText("© OpenStreetMap contributors");
  await expect(page.locator('li[data-source="tdx"]')).toContainText("未確認");
});

for (const [label, viewport] of [
  ["手機", MOBILE],
  ["桌面", DESKTOP],
] as const) {
  test(`axe 無障礙檢查（${label}）`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/settings/data/sources");
    await page.locator("h1").waitFor();
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    const severe = results.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical",
    );
    expect(
      severe.map((v) => `${v.id}（${v.impact}）：${v.nodes.map((n) => n.target).join(", ")}`),
    ).toEqual([]);
  });
}
