// 鐵道主資料匯入指令。預設為 dry-run：在交易中執行後回復，只產生差異報告；加 --apply 才寫入。
//
//   npm run import -- tdx-fetch <system>                 下載 TDX 原始資料到 data/raw/（需金鑰）
//   npm run import -- tdx <system> [--raw <dir>] [--apply]
//   npm run import -- manual <file.yaml> [--apply]
//   npm run import -- quality                            產生資料品質報告
//
// 審核檔：data/review/<system>.yaml（同系統同名車站的合併決定，BR-22）。
// 報告輸出：data/reports/（不進 Git）。
import { mkdir, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import type pg from "pg";
import { connect } from "../db/connection.mts";
import { runImport, type ImportResult } from "./apply.mts";
import { loadManualFile } from "./manual.mts";
import type { NormalizedSnapshotInput } from "./model.mts";
import { collectQuality, renderImportReport, renderQualityReport } from "./report.mts";
import { loadDecisions } from "./review.mts";
import { fetchSystem, readRawBundle } from "./tdx/client.mts";
import { normalizeTdx } from "./tdx/normalize.mts";
import { TDX_SYSTEMS } from "./tdx/systems.mts";

const REPORT_DIR = "data/reports";

function taipeiStamp(d = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Taipei",
    dateStyle: "short",
    timeStyle: "medium",
  }).format(d);
}

async function writeReport(name: string, body: string) {
  await mkdir(REPORT_DIR, { recursive: true });
  const file = join(REPORT_DIR, `${taipeiStamp().replace(/[: ]/g, "-")}-${name}.md`);
  await writeFile(file, body);
  return file;
}

async function latestRawDir(system: string) {
  const base = join("data/raw/tdx", system);
  const dirs = (await readdir(base).catch(() => [])).sort();
  if (dirs.length === 0) throw new Error(`找不到 ${base} 的原始資料，請先執行 tdx-fetch ${system}`);
  return join(base, dirs[dirs.length - 1]);
}

async function importSnapshot(
  snapshot: NormalizedSnapshotInput,
  apply: boolean,
  extraIssues: string[] = [],
): Promise<void> {
  const decisions = await loadDecisions(
    join("data/review", `${snapshot.systemCode}.yaml`),
    snapshot.systemCode,
  );
  const client: pg.Client = await connect();
  let result: ImportResult | undefined;
  try {
    await client.query("begin");
    result = await runImport(client, snapshot, {
      decisions,
      requireResolvedCandidates: apply,
      triggeredBy: "cli",
    });
    result.issues.unshift(...extraIssues);
    await client.query(apply ? "commit" : "rollback");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    await client.end();
  }
  const mode = apply ? "apply" : "dry-run";
  const file = await writeReport(
    `${snapshot.systemCode}-${mode}`,
    renderImportReport(result, mode),
  );
  const s = result.stats;
  console.log(
    `${mode}｜${snapshot.systemCode}：新增 ${s.inserted}、變更 ${s.updated}、未變 ${s.unchanged}、待審 ${s.pending}、來源消失 ${s.missing}` +
      `｜未審核合併候選 ${result.candidates.filter((c) => !c.resolved).length}｜報告：${file}`,
  );
}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { apply: { type: "boolean", default: false }, raw: { type: "string" } },
  });
  const [command, target] = positionals;

  switch (command) {
    case "tdx-fetch": {
      if (!target) throw new Error("用法：tdx-fetch <system>");
      console.log(`已下載：${await fetchSystem(target)}`);
      return;
    }
    case "tdx": {
      const endpoints = target ? TDX_SYSTEMS[target] : undefined;
      if (!target || !endpoints)
        throw new Error(`用法：tdx <${Object.keys(TDX_SYSTEMS).join("|")}>`);
      const dir = values.raw ?? (await latestRawDir(target));
      const { raw, fetchedAt } = await readRawBundle(dir, endpoints);
      const { snapshot, issues } = normalizeTdx(target, endpoints, raw, { rawDir: dir, fetchedAt });
      await importSnapshot(snapshot, values.apply, issues);
      return;
    }
    case "manual": {
      if (!target) throw new Error("用法：manual <file.yaml>");
      await importSnapshot(await loadManualFile(target), values.apply);
      return;
    }
    case "quality": {
      const client = await connect();
      try {
        const file = await writeReport(
          "quality",
          renderQualityReport(await collectQuality(client), taipeiStamp()),
        );
        console.log(`品質報告：${file}`);
      } finally {
        await client.end();
      }
      return;
    }
    default:
      throw new Error(
        "用法：npm run import -- <tdx-fetch|tdx|manual|quality> …（說明見 scripts/import/cli.mts）",
      );
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
