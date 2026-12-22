import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";
import { ALL_PAGES, DESKTOP, MOBILE } from "./pages";

// 驗收 1-7：五大入口（含設定頁）在手機與桌面都沒有 serious／critical 等級問題
for (const [label, viewport] of [
  ["手機", MOBILE],
  ["桌面", DESKTOP],
] as const) {
  test.describe(`axe 無障礙檢查（${label}）`, () => {
    test.use({ viewport });

    for (const p of ALL_PAGES) {
      test(p.path, async ({ page }) => {
        await page.goto(p.path);
        // 串流中載入畫面與頁面會短暫並存；等到只剩一個 h1 再檢查
        await expect(page.locator("h1")).toHaveCount(1);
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
  });
}
