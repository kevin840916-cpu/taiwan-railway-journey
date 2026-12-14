// 資料庫測試（需要 DATABASE_URL 指向拋棄式 PostgreSQL + PostGIS）：npm run test:db
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/db/**/*.test.ts"],
    environment: "node",
    globalSetup: ["tests/db/global-setup.mts"],
    // 共用同一個資料庫，逐檔執行避免交易互相干擾
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
