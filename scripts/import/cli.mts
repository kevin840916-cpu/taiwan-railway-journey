// 鐵道主資料匯入指令。預設為 dry-run：在交易中執行後回復，只產生差異報告；加 --apply 才寫入。
//
//   npm run import -- datagov-fetch tra                  下載 data.gov.tw 臺鐵資料到 data/raw/（不需金鑰，D-48）
//   npm run import -- datagov tra [--raw <dir>] [--apply] 依 data/review/tra-scope.yaml 匯入臺鐵
//   npm run import -- datagov afr [--raw <dir>] [--apply] 依 data/review/afr-scope.yaml 匯入林鐵（原始檔在版控，D-49）
//   npm run import -- osm-fetch <system>                 以範圍檔的 Overpass 查詢擷取 OSM，存 data/sources/osm-<system>/（D-50）
//   npm run import -- osm <system> [--apply]             依 data/review/<system>-scope.yaml 匯入 OSM 車站與站序
//   npm run import -- tdx-fetch <system>                 下載 TDX 原始資料到 data/raw/（需金鑰）
//   npm run import -- tdx <system> [--raw <dir>] [--apply]
//   npm run import -- manual <file.yaml> [--apply]
//   npm run import -- quality                            產生資料品質報告
//   npm run import -- groups-candidates                  列出轉乘群組候選，寫入 data/review/station-groups.yaml（D-55）
//   npm run import -- groups [--apply]                   寫入審核檔中 decision: accept 的轉乘群組
//   npm run import -- aliases [--apply]                  寫入 data/review/station-aliases.yaml 的車站別名（舊站名）
//   npm run import -- geometry-fetch <system>            依 data/review/geometry-queries.yaml 擷取 OSM 軌道，存 data/cache/（D-60）
//   npm run import -- geometry-build <system>            計算路段線型，寫 data/sources/osm-geometry/<system>/（進版控）＋報告
//   npm run import -- geometry <system> [--apply]        把路段線型寫入 rail.segments（官方里程不覆寫）
//
// 審核檔：data/review/<system>.yaml（同系統同名車站的合併決定，BR-22）。
// 報告輸出：data/reports/（不進 Git）。
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import type pg from "pg";
import { connect } from "../db/connection.mts";
import {
  fetchTra,
  loadTraScope,
  normalizeTra,
  readTraRaw,
  renderTraAppendix,
} from "./datagov/tra.mts";
import {
  AFR_SOURCE_DIR,
  loadAfrScope,
  normalizeAfr,
  readAfrRaw,
  renderAfrAppendix,
} from "./datagov/afr.mts";
import { runImport, type ImportResult } from "./apply.mts";
import {
  applyGeometry,
  computeSegmentGeometries,
  fetchGeometry,
  geometrySourceDir,
  loadGeometryConfig,
  loadGeometryInput,
  readGeometryCache,
  readGeometrySource,
  renderBuildReport,
  writeGeometrySource,
} from "./geometry/segments.mts";
import {
  fetchOsm,
  loadOsmScope,
  normalizeOsm,
  readOsmSource,
  renderOsmAppendix,
} from "./osm/osm.mts";
import { ALIASES_REVIEW_FILE, applyAliases, parseAliasesReview } from "./aliases.mts";
import {
  applyGroups,
  GROUPS_REVIEW_FILE,
  parseGroupsReview,
  writeGroupCandidates,
} from "./groups.mts";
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

async function latestRawDir(system: string, root = "data/raw/tdx", fetchCommand = "tdx-fetch") {
  const base = join(root, system);
  const dirs = (await readdir(base).catch(() => [])).sort();
  if (dirs.length === 0)
    throw new Error(`找不到 ${base} 的原始資料，請先執行 ${fetchCommand} ${system}`);
  return join(base, dirs[dirs.length - 1]);
}

async function importSnapshot(
  snapshot: NormalizedSnapshotInput,
  apply: boolean,
  extraIssues: string[] = [],
  appendix = "",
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
    renderImportReport(result, mode) + appendix,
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
    case "datagov-fetch": {
      if (target !== "tra") throw new Error("用法：datagov-fetch tra（目前只支援臺鐵）");
      console.log(`已下載：${await fetchTra()}`);
      return;
    }
    case "datagov": {
      if (target === "afr") {
        const dir = values.raw ?? AFR_SOURCE_DIR;
        const raw = await readAfrRaw(dir);
        const { snapshot, issues, summary } = normalizeAfr(raw, await loadAfrScope(), {
          sourceDir: dir,
          manifest: raw.manifest,
        });
        await importSnapshot(
          snapshot,
          values.apply,
          issues,
          renderAfrAppendix(summary, raw.manifest),
        );
        return;
      }
      if (target !== "tra") throw new Error("用法：datagov <tra|afr> [--raw <dir>] [--apply]");
      const dir = values.raw ?? (await latestRawDir("tra", "data/raw/datagov", "datagov-fetch"));
      const raw = await readTraRaw(dir);
      const { snapshot, issues, summary } = normalizeTra(raw, await loadTraScope(), {
        rawDir: dir,
        manifest: raw.manifest,
      });
      await importSnapshot(
        snapshot,
        values.apply,
        issues,
        renderTraAppendix(summary, raw.manifest),
      );
      return;
    }
    case "osm-fetch": {
      if (!target) throw new Error("用法：osm-fetch <system>");
      console.log(`已擷取：${await fetchOsm(target)}`);
      return;
    }
    case "osm": {
      if (!target) throw new Error("用法：osm <system> [--raw <dir>] [--apply]");
      const scope = await loadOsmScope(target);
      const { elements, manifest } = await readOsmSource(target, values.raw);
      const { snapshot, issues, summary } = normalizeOsm(elements, scope, { manifest });
      await importSnapshot(
        snapshot,
        values.apply,
        issues,
        renderOsmAppendix(scope, summary, manifest),
      );
      return;
    }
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
    case "groups-candidates": {
      const client = await connect();
      try {
        const r = await writeGroupCandidates(client);
        console.log(
          `轉乘群組候選 ${r.total} 組｜審核檔 ${r.file}：新增 ${r.added}、保留既有 ${r.kept}` +
            (r.stale.length ? `｜已不在候選中（請人工確認）：${r.stale.join(", ")}` : ""),
        );
      } finally {
        await client.end();
      }
      return;
    }
    case "groups": {
      const review = parseGroupsReview(await readFile(GROUPS_REVIEW_FILE, "utf8"));
      const client = await connect();
      const mode = values.apply ? "apply" : "dry-run";
      let out: Awaited<ReturnType<typeof applyGroups>>;
      try {
        await client.query("begin");
        out = await applyGroups(client, review);
        await client.query(values.apply ? "commit" : "rollback");
      } catch (error) {
        await client.query("rollback");
        throw error;
      } finally {
        await client.end();
      }
      const counts = (d: string) => review.groups.filter((g) => g.decision === d).length;
      const file = await writeReport(
        `station-groups-${mode}`,
        [
          `# 轉乘群組 ${mode}（${taipeiStamp()}）`,
          "",
          `審核檔：${GROUPS_REVIEW_FILE}｜接受 ${counts("accept")}、拒絕 ${counts("reject")}、待定 ${counts("pending")}`,
          "",
          `新增 ${out.stats.inserted}、變更 ${out.stats.updated}、未變 ${out.stats.unchanged}`,
          "",
          ...out.changes.map((c) => `- ${c}`),
          "",
        ].join("\n"),
      );
      console.log(
        `${mode}｜轉乘群組：新增 ${out.stats.inserted}、變更 ${out.stats.updated}、未變 ${out.stats.unchanged}｜待定 ${counts("pending")}｜報告：${file}`,
      );
      return;
    }
    case "aliases": {
      const review = parseAliasesReview(await readFile(ALIASES_REVIEW_FILE, "utf8"));
      const client = await connect();
      const mode = values.apply ? "apply" : "dry-run";
      let out: Awaited<ReturnType<typeof applyAliases>>;
      try {
        await client.query("begin");
        out = await applyAliases(client, review);
        await client.query(values.apply ? "commit" : "rollback");
      } catch (error) {
        await client.query("rollback");
        throw error;
      } finally {
        await client.end();
      }
      const file = await writeReport(
        `station-aliases-${mode}`,
        [
          `# 車站別名 ${mode}（${taipeiStamp()}）`,
          "",
          `審核檔：${ALIASES_REVIEW_FILE}｜新增 ${out.inserted}、已存在 ${out.unchanged}`,
          "",
          ...out.changes.map((c) => `- ${c}`),
          "",
        ].join("\n"),
      );
      console.log(
        `${mode}｜車站別名：新增 ${out.inserted}、已存在 ${out.unchanged}｜報告：${file}`,
      );
      return;
    }
    case "geometry-fetch": {
      if (!target) throw new Error("用法：geometry-fetch <system>");
      console.log(`已擷取 ${await fetchGeometry(target)}`);
      return;
    }
    case "geometry-build": {
      if (!target) throw new Error("用法：geometry-build <system>");
      const cfg = await loadGeometryConfig(target);
      const cache = await readGeometryCache(target);
      const client = await connect();
      let input: Awaited<ReturnType<typeof loadGeometryInput>>;
      try {
        input = await loadGeometryInput(client, target);
      } finally {
        await client.end();
      }
      const result = computeSegmentGeometries({ ...input, ways: cache.ways }, cfg);
      const source = await writeGeometrySource({
        type: "FeatureCollection",
        properties: {
          system: target,
          osmBaseTimestamp: cache.osmBaseTimestamp,
          fetchedAt: cache.fetchedAt,
          query: cache.query,
          maxSnapM: cfg.maxSnapM,
          maxDetour: cfg.maxDetour,
          toleranceM: cfg.toleranceM,
          parallelTrackM: cfg.parallelTrackM,
          license: "Open Database License (ODbL) 1.0 — https://www.openstreetmap.org/copyright",
          attribution: "© OpenStreetMap contributors",
        },
        features: result.features,
      });
      const file = await writeReport(
        `geometry-build-${target}`,
        renderBuildReport(
          target,
          input,
          result,
          { osmBaseTimestamp: cache.osmBaseTimestamp, wayCount: cache.ways.length, cfg },
          taipeiStamp(),
        ),
      );
      console.log(
        `${target}｜路段 ${input.segments.length}：成功 ${result.features.length}、失敗 ${result.failures.length}｜線型檔：${source}｜報告：${file}`,
      );
      return;
    }
    case "geometry": {
      if (!target) throw new Error("用法：geometry <system> [--apply]");
      const collection = await readGeometrySource(target);
      const sourceRef = join(geometrySourceDir(target), "segments.geojson");
      const client = await connect();
      const mode = values.apply ? "apply" : "dry-run";
      let out: Awaited<ReturnType<typeof applyGeometry>>;
      try {
        await client.query("begin");
        out = await applyGeometry(client, collection, sourceRef);
        await client.query(values.apply ? "commit" : "rollback");
      } catch (error) {
        await client.query("rollback");
        throw error;
      } finally {
        await client.end();
      }
      const { stats } = out;
      console.log(
        `${mode}｜${target} 路段線型：寫入線型 ${stats.geomSet}、補估算長度 ${stats.lengthAdded}、未變 ${stats.unchanged}、保留官方里程 ${stats.officialKept}｜無線型路段 ${out.missingInSource.length}`,
      );
      return;
    }
    default:
      throw new Error(
        "用法：npm run import -- <datagov-fetch|datagov|osm-fetch|osm|tdx-fetch|tdx|manual|quality|groups-candidates|groups|aliases|geometry-fetch|geometry-build|geometry> …（說明見 scripts/import/cli.mts）",
      );
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
