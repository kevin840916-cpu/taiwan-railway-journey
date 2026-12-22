import AxeBuilder from "@axe-core/playwright";
import manifest from "../../src/data/rail/generated/manifest.json" with { type: "json" };
import { expect, test } from "./fixtures";
import { DESKTOP, MOBILE } from "./pages";

// 驗收 3-5：路線頁與車站頁（Phase 3A 主資料；Phase 4 起登入後加上狀態與完成率）

/** 站序圖先畫主資料版本，私人狀態讀到後替換；兩者會短暫並存，等替換完成再檢查。 */
async function privateDiagram(page: import("@playwright/test").Page) {
  await expect(page.getByTestId("line-diagram")).toHaveCount(1);
  await expect(page.locator("li[data-station][data-status]").first()).toBeAttached();
}

test.describe("路線頁", () => {
  test("/lines 的車站數由匯出資料計算", async ({ page }) => {
    await page.goto("/lines");
    for (const [system, count] of Object.entries(manifest.stationsBySystem)) {
      const card = page.locator(`[data-system="${system}"]`);
      if (count > 0) {
        await expect(card).toContainText(`${count} 座車站`);
        // Phase 4：完成率的分母由資料庫函式計算，必須與匯出資料的車站數一致（BR-90）
        await expect(card).toContainText(new RegExp(`車站解鎖 \\d+ / ${count} 站`));
      } else await expect(card).toContainText("車站資料尚未收錄");
    }
  });

  test("沒有路線的系統顯示空白狀態與資料來源連結", async ({ page }) => {
    await page.goto("/lines/sugar");
    await expect(page.getByRole("heading", { name: "此系統的路線資料尚未匯入" })).toBeVisible();
    await expect(page.getByRole("link", { name: "查看資料來源" })).toHaveAttribute(
      "href",
      "/settings/data/sources",
    );
  });

  test("分岔分欄：中和新蘆線自大橋頭分岔往蘆洲", async ({ page }) => {
    await page.goto("/lines/trtc/o");
    await expect(page.getByRole("heading", { level: 1, name: "中和新蘆線" })).toBeVisible();
    const branch = page.locator('[data-variant="luzhou"]');
    await expect(branch.getByRole("heading")).toContainText("自大橋頭");
    await expect(branch.getByRole("link", { name: /蘆洲/ })).toBeVisible();
  });

  test("環狀線標示回到起點", async ({ page }) => {
    await page.goto("/lines/klrt/c");
    await privateDiagram(page);
    await expect(page.getByText(/環狀線：回到起點/)).toBeVisible();
  });

  test("有官方里程的路線顯示里程", async ({ page }) => {
    await page.goto("/lines/afr/zhushan");
    await privateDiagram(page);
    await expect(page.locator('[data-station="afr-381"]')).toContainText("6.25 km");
  });

  test("3-12 沒有官方里程的路線：累計里程標示「約」，說明為依 OSM 線型估算", async ({ page }) => {
    await page.goto("/lines/thsr/main");
    await privateDiagram(page);
    await expect(page.locator('[data-station="thsr-nangang"]')).toContainText("約 0 km");
    await expect(page.locator('[data-station="thsr-zuoying"]')).toContainText(/約 [\d,.]+ km/);
    const note = page.getByTestId("line-km-note");
    await expect(note).toContainText(/主線全長約 [\d,.]+ km（估算）/);
    await expect(note).toContainText("OpenStreetMap 軌道線型估算");
  });

  test("有官方里程的路線不混入估算", async ({ page }) => {
    await page.goto("/lines/afr/zhushan");
    await expect(page.getByTestId("line-km-note")).toContainText("里程為官方資料的累計里程。");
    await privateDiagram(page);
    await expect(page.locator('[data-station="afr-381"]')).not.toContainText("約");
  });

  test("車站連到車站頁", async ({ page }) => {
    await page.goto("/lines/thsr/main");
    await page.locator('[data-station="thsr-banqiao"]').getByRole("link").click();
    await expect(page).toHaveURL(/\/stations\/thsr-banqiao$/);
  });
});

test.describe("車站頁", () => {
  test("板橋：轉乘群組列出其他三個系統的車站", async ({ page }) => {
    await page.goto("/stations/tra-1020");
    await expect(page.getByRole("heading", { level: 1, name: "板橋" })).toBeVisible();
    const group = page.getByRole("region", { name: /轉乘群組/ });
    await expect(group.getByRole("link")).toHaveCount(3);
    await expect(page.getByRole("link", { name: "在地圖上查看" }).first()).toHaveAttribute(
      "href",
      "/map?station=tra-1020",
    );
  });

  test("舊站名與資料來源", async ({ page }) => {
    await page.goto("/stations/krtc-o1");
    await expect(page.getByText("西子灣")).toBeVisible();
    await expect(page.getByRole("region", { name: "資料來源" })).toContainText("OpenStreetMap");
  });

  test("我們的紀錄：狀態、登記造訪入口；貓咪區塊說明開放時程", async ({ page }) => {
    await page.goto("/stations/afr-370");
    const records = page.getByRole("region", { name: "我們的紀錄" });
    await expect(records.getByText("未造訪", { exact: true })).toBeVisible();
    await expect(records.getByRole("link", { name: "登記造訪" })).toHaveAttribute(
      "href",
      "/record/visit?station=afr-370",
    );
    await expect(records).toContainText("還沒有造訪紀錄");
    await expect(page.getByRole("region", { name: "貓咪" })).toContainText("不擅自餵食");
  });

  test("站址頁", async ({ page }) => {
    await page.goto("/stations/tra-1020/sites/current");
    await expect(page.getByRole("heading", { level: 1, name: "板橋・現行站址" })).toBeVisible();
  });

  // Cache Components 會先送出外框（HTTP 200），再串流找不到畫面並加上 noindex（D-57）
  test("不存在的車站、路線與站址顯示找不到畫面", async ({ page }) => {
    for (const path of [
      "/stations/no-such-station",
      "/lines/tra/no-such-line",
      "/lines/no-such-system",
      "/stations/tra-1020/sites/no-such-site",
    ]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: "找不到這一站" }), path).toBeVisible();
      await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
    }
  });
});

for (const [label, viewport] of [
  ["手機", MOBILE],
  ["桌面", DESKTOP],
] as const) {
  test.describe(`axe 無障礙檢查：路線與車站頁（${label}）`, () => {
    test.use({ viewport });
    for (const path of ["/lines/trtc/o", "/lines/klrt/c", "/stations/tra-1020", "/lines/sugar"]) {
      test(path, async ({ page }) => {
        await page.goto(path);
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
  });
}
