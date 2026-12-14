// 驗收 1-2：元件與功能模組不得直接寫十六進位色碼，一律透過 Design Tokens。
// 色碼只允許出現在 src/app/globals.css（Token 定義檔）。
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOTS = ["src/components", "src/features"];
const EXT = /\.(tsx?|jsx?|css)$/;
const HEX = /#[0-9a-fA-F]{3,8}\b/g;

function walk(dir) {
  let out = [];
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return out; // 目錄尚未建立（例如 src/features 在 Phase 1 為空）
  }
  for (const name of entries) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out = out.concat(walk(p));
    else if (EXT.test(name)) out.push(p);
  }
  return out;
}

const hits = [];
for (const root of ROOTS) {
  for (const file of walk(root)) {
    readFileSync(file, "utf8")
      .split("\n")
      .forEach((line, i) => {
        for (const m of line.matchAll(HEX)) {
          hits.push(`${relative(process.cwd(), file)}:${i + 1}  ${m[0]}`);
        }
      });
  }
}

if (hits.length) {
  console.error(`發現 ${hits.length} 處硬編碼色碼（請改用 Design Tokens）：`);
  for (const h of hits) console.error(`  ${h}`);
  process.exit(1);
}
console.log(`check-tokens：${ROOTS.join("、")} 沒有硬編碼色碼。`);
