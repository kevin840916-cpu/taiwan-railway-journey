// E2E 共用 fixture：預設攔截 OpenFreeMap（底圖），測試不依賴外部服務（驗收 3-7 也靠這個驗證底圖失敗時的行為）。
import { test as base, expect } from "@playwright/test";

export const test = base.extend<{ blockBasemap: void }>({
  blockBasemap: [
    async ({ context }, use) => {
      await context.route(/tiles\.openfreemap\.org/, (route) => route.abort("blockedbyclient"));
      await use();
    },
    { auto: true },
  ],
});

export { expect };
