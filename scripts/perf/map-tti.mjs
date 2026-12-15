// 驗收 3-8：以 Chrome DevTools Protocol 模擬手機 4G，量測地圖頁可互動時間。
// 先 `npm run build && npx next start -p 3300`，再 `node scripts/perf/map-tti.mjs [網址]`。
// 會連到 OpenFreeMap 取得底圖（與實際使用相同）；結果寫在 docs/ACCEPTANCE_TESTS.md。
import { chromium, devices } from "playwright";

const base = process.argv[2] ?? "http://localhost:3300";
const RUNS = 3;
const PROFILES = [
  // Lighthouse 行動版預設（Slow 4G）：RTT 150ms、下行 1.6 Mbps、上行 750 Kbps、CPU 4 倍降速
  { name: "Slow 4G", latency: 150, down: 1.6e6, up: 750e3, cpu: 4 },
  // Chrome DevTools「Fast 4G」：RTT 60ms、下行 9 Mbps、上行 1.5 Mbps、CPU 4 倍降速
  { name: "Fast 4G", latency: 60, down: 9e6, up: 1.5e6, cpu: 4 },
];

const browser = await chromium.launch();
for (const p of PROFILES) {
  const rows = [];
  for (let i = 0; i < RUNS; i++) {
    const ctx = await browser.newContext({ ...devices["iPhone 13"] });
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: p.latency,
      downloadThroughput: p.down / 8,
      uploadThroughput: p.up / 8,
    });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: p.cpu });
    const t0 = Date.now();
    await page.goto(`${base}/map`, { waitUntil: "commit" });
    // 搜尋列可輸入：搜尋、列表、附近車站、圖層開關已可使用
    await page.getByRole("combobox").first().waitFor({ state: "visible" });
    const search = Date.now() - t0;
    // 地圖 load 事件：底圖、鐵道圖層第一次完整繪製
    await page.locator('[data-map-ready="true"]').waitFor({ timeout: 60_000 });
    const map = Date.now() - t0;
    // 路段線型（D-60）載入並替換直線：地圖已可操作，線型是之後才補上的
    await page.locator('[data-geometry="loaded"]').waitFor({ timeout: 60_000 });
    rows.push({ search, map, geometry: Date.now() - t0 });
    await ctx.close();
  }
  const fmt = (k) => rows.map((r) => (r[k] / 1000).toFixed(1)).join("／");
  console.log(
    `${p.name}：搜尋列可用 ${fmt("search")} 秒；地圖完整繪製 ${fmt("map")} 秒；線型替換完成 ${fmt("geometry")} 秒`,
  );
}
await browser.close();
