import AxeBuilder from "@axe-core/playwright";
import manifest from "../../src/data/rail/generated/manifest.json" with { type: "json" };
import { expect, test } from "./fixtures";
import { DESKTOP, MOBILE } from "./pages";

// 驗收 3-5：路線頁與車站頁（Phase 3A，只有主資料）

test.describe("路線頁", () => {
  test("/lines 的車站數由匯出資料計算", async ({ page }) => {
    await page.goto("/lines");
    for (const [system, count] of Object.entries(manifest.stationsBySystem)) {
      const card = page.locator(`[data-system="${system}"]`);
      if (count > 0) await expect(card).toContainText(`${count} 座車站`);
      else await expect(card).toContainText("車站資料尚未收錄");
    }
    // 沒有造訪紀錄前不顯示完成率
    await expect(page.getByText("%")).toHaveCount(0);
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
    await expect(page.getByText(/環狀線：回到起點/)).toBeVisible();
  });

  test("有官方里程的路線顯示里程", async ({ page }) => {
    await page.goto("/lines/afr/zhushan");
    await expect(page.locator('[data-station="afr-381"]')).toContainText("6.25 km");
  });

  test("3-12 沒有官方里程的路線：累計里程標示「約」，說明為依 OSM 線型估算", async ({ page }) => {
    await page.goto("/lines/thsr/main");
    await expect(page.locator('[data-station="thsr-nangang"]')).toContainText("約 0 km");
    await expect(page.locator('[data-station="thsr-zuoying"]')).toContainText(/約 [\d,.]+ km/);
    const note = page.getByTestId("line-km-note");
    await expect(note).toContainText(/主線全長約 [\d,.]+ km（估算）/);
    await expect(note).toContainText("OpenStreetMap 軌道線型估算");
  });

  test("有官方里程的路線不混入估算", async ({ page }) => {
    await page.goto("/lines/afr/zhushan");
    await expect(page.getByTestId("line-km-note")).toContainText("里程為官方資料的累計里程。");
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

  test("不顯示造訪狀態，私人與貓咪區塊說明開放時程", async ({ page }) => {
    await page.goto("/stations/afr-370");
    await expect(page.getByRole("region", { name: "我們的紀錄" })).toContainText("Phase 4");
    await expect(page.getByRole("region", { name: "貓咪" })).toContainText("不擅自餵食");
    for (const status of ["已解鎖", "曾經過", "深度探索", "未造訪"]) {
      await expect(page.getByText(status, { exact: true })).toHaveCount(0);
    }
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
