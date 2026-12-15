// MapLibre GL 6 的 Web Worker 是獨立檔案，打包工具不會自動複製。
// 建置與開發前把它複製到 public/vendor/（不進版控），檔名含版本以免瀏覽器快取舊版。
import { copyFile, mkdir, readdir, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const pkgPath = require.resolve("maplibre-gl/package.json");
const { version } = require(pkgPath);
const outDir = "public/vendor";
const name = `maplibre-gl-worker-${version}.mjs`;

await mkdir(outDir, { recursive: true });
for (const f of await readdir(outDir)) {
  if (f.startsWith("maplibre-gl-worker-") && f !== name) await rm(join(outDir, f));
}
await copyFile(join(dirname(pkgPath), "dist", "maplibre-gl-worker.mjs"), join(outDir, name));
console.log(`已複製 ${join(outDir, name)}`);
