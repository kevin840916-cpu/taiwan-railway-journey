// 政府資料開放平臺（data.gov.tw）臺鐵轉接器（D-48）。不需金鑰。
//
// 來源（國營臺灣鐵路公司，政府資料開放授權條款第 1 版）：
//   - 臺鐵車站基本資料集  https://data.gov.tw/dataset/33425  站碼、站名、地址、經緯度
//   - 臺鐵鐵路里程        https://data.gov.tw/dataset/6999   路線名稱、站碼、累積里程
//
// 里程資料集沒有路線代碼與站序：站序依累積里程排序；路線代碼與收錄範圍由版控的
// data/review/tra-scope.yaml 決定（新出現的路線一律報錯，必須先人工決定收或不收）。
// 里程表中查不到車站資料的站碼（可能是號誌站或已廢止站，無法確認）不建立車站，只列在報告。
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import type { NormalizedSnapshotInput } from "../model.mts";

export const TRA_DATASETS = {
  stations: {
    datasetId: 33425,
    title: "臺鐵車站基本資料集",
    downloadUrl:
      "https://ods.railway.gov.tw/tra-ods-web/ods/download/dataResource/0518b833e8964d53bfea3f7691aea0ee",
  },
  mileage: {
    datasetId: 6999,
    title: "臺鐵鐵路里程",
    downloadUrl:
      "https://ods.railway.gov.tw/tra-ods-web/ods/download/dataResource/f0906cb8dcee4dfd9eb5f8a9a2bd0f5a",
  },
} as const;

const PUBLISHER = "國營臺灣鐵路公司";
const RAW_ROOT = "data/raw/datagov/tra";
const METADATA_API = "https://data.gov.tw/api/v2/rest/dataset/";

// ---------- 原始資料格式（依 2026-12-15 實際下載檔案） ----------

export const traStationRawSchema = z.array(
  z.object({
    stationCode: z.string().trim().min(1),
    stationName: z.string().trim().min(1),
    stationEName: z.string().trim().optional(),
    stationAddrTw: z.string().trim().optional(),
    gps: z.string().trim().optional(),
  }),
);

export const traMileageRawSchema = z.array(
  z.object({
    lineName: z.string().trim().min(1),
    fkSta: z.string().trim().min(1),
    staMil: z.string().trim().min(1),
  }),
);

// ---------- 收錄範圍（data/review/tra-scope.yaml） ----------

export const traScopeSchema = z
  .object({
    system: z.literal("tra"),
    /** 收錄的路線：source 為里程資料集的路線名稱，id 為本專案的外部代碼（決定路線 code） */
    lines: z
      .array(
        z.object({
          source: z.string().min(1),
          id: z.string().regex(/^[a-z0-9-]+$/),
          kind: z.enum(["main", "branch"]),
        }),
      )
      .min(1),
    /** 不收錄的路線（必須寫原因） */
    excludedLines: z
      .array(z.object({ source: z.string().min(1), reason: z.string().min(2) }))
      .default([]),
    /** 不建立為車站的站碼（必須寫原因） */
    excludedStations: z
      .array(z.object({ code: z.string().min(1), reason: z.string().min(2) }))
      .default([]),
  })
  .superRefine((scope, ctx) => {
    const sources = [
      ...scope.lines.map((l) => l.source),
      ...scope.excludedLines.map((l) => l.source),
    ];
    for (const name of new Set(sources)) {
      if (sources.filter((s) => s === name).length > 1) {
        ctx.addIssue({ code: "custom", message: `路線「${name}」在收錄範圍檔重複出現` });
      }
    }
    const ids = scope.lines.map((l) => l.id);
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({ code: "custom", message: "收錄範圍檔的路線 id 重複" });
    }
  });
export type TraScope = z.infer<typeof traScopeSchema>;

export async function loadTraScope(path = "data/review/tra-scope.yaml"): Promise<TraScope> {
  return traScopeSchema.parse(parseYaml(await readFile(path, "utf8")));
}

// ---------- 擷取 ----------

export type TraDatasetMeta = {
  key: keyof typeof TRA_DATASETS;
  datasetId: number;
  title: string;
  publisher: string;
  downloadUrl: string;
  /** data.gov.tw 資料集詮釋資料的最後更新時間；查不到時為 null */
  modified: string | null;
  sha256: string;
};

export type TraManifest = { fetchedAt: string; datasets: TraDatasetMeta[] };

async function fetchModified(datasetId: number): Promise<string | null> {
  try {
    const res = await fetch(`${METADATA_API}${datasetId}`);
    if (!res.ok) return null;
    const body = (await res.json()) as { result?: { modifiedDate?: string } };
    return body.result?.modifiedDate ?? null;
  } catch {
    return null;
  }
}

/** 下載兩個資料集到 data/raw/datagov/tra/<時間>/（不進 Git），回傳目錄。 */
export async function fetchTra(now = new Date()): Promise<string> {
  const dir = join(RAW_ROOT, now.toISOString().replace(/[:.]/g, "-"));
  await mkdir(dir, { recursive: true });
  const datasets: TraDatasetMeta[] = [];
  for (const key of Object.keys(TRA_DATASETS) as (keyof typeof TRA_DATASETS)[]) {
    const ds = TRA_DATASETS[key];
    const res = await fetch(ds.downloadUrl);
    if (!res.ok) throw new Error(`${ds.title} 下載失敗：HTTP ${res.status}`);
    const text = await res.text();
    // 先驗證格式，避免把錯誤頁面當成資料存下來
    const schema = key === "stations" ? traStationRawSchema : traMileageRawSchema;
    schema.parse(JSON.parse(text));
    await writeFile(join(dir, `${key}.json`), text);
    datasets.push({
      key,
      datasetId: ds.datasetId,
      title: ds.title,
      publisher: PUBLISHER,
      downloadUrl: ds.downloadUrl,
      modified: await fetchModified(ds.datasetId),
      sha256: createHash("sha256").update(text).digest("hex"),
    });
  }
  const manifest: TraManifest = { fetchedAt: now.toISOString(), datasets };
  await writeFile(join(dir, "manifest.json"), JSON.stringify(manifest, null, 2));
  return dir;
}

export async function readTraRaw(dir: string) {
  const read = async (name: string) =>
    JSON.parse(await readFile(join(dir, `${name}.json`), "utf8")) as unknown;
  return {
    stations: await read("stations"),
    mileage: await read("mileage"),
    manifest: (await read("manifest")) as TraManifest,
  };
}

// ---------- 正規化 ----------

/** 「緯度 經度」（以空白分隔）→ 位置；格式不符回傳 null。 */
export function parseTraGps(gps: string | undefined): { lon: number; lat: number } | null {
  if (!gps) return null;
  const parts = gps.trim().split(/\s+/).map(Number);
  if (parts.length !== 2 || parts.some((n) => !Number.isFinite(n))) return null;
  const [lat, lon] = parts;
  return { lon, lat };
}

export type TraNormalizeSummary = {
  /** 里程表中查不到車站資料、因此略過的站碼（依路線） */
  unknownCodesByLine: Record<string, string[]>;
  /** 有車站資料、但只出現在不收錄路線上的車站 */
  stationsOnlyOnExcludedLines: { code: string; name: string; lines: string[] }[];
  /** 依收錄範圍檔排除的車站 */
  excludedStations: { code: string; name: string | null; reason: string }[];
  excludedLines: { source: string; reason: string; stationCount: number }[];
};

export function normalizeTra(
  raw: { stations: unknown; mileage: unknown },
  scope: TraScope,
  meta: { rawDir?: string; manifest?: TraManifest } = {},
): { snapshot: NormalizedSnapshotInput; issues: string[]; summary: TraNormalizeSummary } {
  const stations = traStationRawSchema.parse(raw.stations);
  const mileage = traMileageRawSchema.parse(raw.mileage);
  const issues: string[] = [];

  const byCode = new Map(stations.map((s) => [s.stationCode, s]));
  if (byCode.size !== stations.length) throw new Error("臺鐵車站資料的站碼重複");

  // 新出現的路線一律停下，必須先在收錄範圍檔決定收或不收
  const sourceLines = [...new Set(mileage.map((m) => m.lineName))];
  const known = new Set([
    ...scope.lines.map((l) => l.source),
    ...scope.excludedLines.map((l) => l.source),
  ]);
  const unknownLines = sourceLines.filter((n) => !known.has(n));
  if (unknownLines.length > 0) {
    throw new Error(
      `里程資料出現收錄範圍檔沒有的路線：${unknownLines.join("、")}。請先在 data/review/tra-scope.yaml 決定收錄或排除。`,
    );
  }
  for (const l of scope.lines) {
    if (!sourceLines.includes(l.source))
      issues.push(`收錄範圍檔的路線「${l.source}」不在本次里程資料中`);
  }

  const excludedCodes = new Map(scope.excludedStations.map((e) => [e.code, e.reason]));
  const includedLineNames = new Set(scope.lines.map((l) => l.source));

  const summary: TraNormalizeSummary = {
    unknownCodesByLine: {},
    stationsOnlyOnExcludedLines: [],
    excludedStations: scope.excludedStations.map((e) => ({
      code: e.code,
      name: byCode.get(e.code)?.stationName ?? null,
      reason: e.reason,
    })),
    excludedLines: scope.excludedLines.map((e) => ({
      source: e.source,
      reason: e.reason,
      stationCount: mileage.filter((m) => m.lineName === e.source).length,
    })),
  };

  const lineStations: NormalizedSnapshotInput["lineStations"] = [];
  const usedCodes = new Set<string>();
  for (const line of scope.lines) {
    const rows = mileage
      .filter((m) => m.lineName === line.source)
      .map((m) => ({ code: m.fkSta, km: Number(m.staMil) }));
    const bad = rows.filter((r) => !Number.isFinite(r.km) || r.km < 0);
    if (bad.length > 0) {
      throw new Error(`路線「${line.source}」的里程格式錯誤：${bad.map((b) => b.code).join("、")}`);
    }
    const unknown = rows.filter((r) => !byCode.has(r.code)).map((r) => r.code);
    if (unknown.length > 0) summary.unknownCodesByLine[line.source] = unknown;

    const kept = rows
      .filter((r) => byCode.has(r.code) && !excludedCodes.has(r.code))
      .sort((a, b) => a.km - b.km);
    for (let i = 1; i < kept.length; i++) {
      if (kept[i].km === kept[i - 1].km) {
        throw new Error(
          `路線「${line.source}」有兩站里程相同（${kept[i - 1].code}、${kept[i].code}，${kept[i].km} km），無法決定站序，請先在收錄範圍檔處理。`,
        );
      }
    }
    kept.forEach((r, seq) => {
      usedCodes.add(r.code);
      lineStations.push({
        lineExternalId: line.id,
        variant: "main",
        seq,
        stationExternalId: r.code,
        kmMarker: r.km,
      });
    });
  }

  for (const s of stations) {
    if (usedCodes.has(s.stationCode) || excludedCodes.has(s.stationCode)) continue;
    const lines = [
      ...new Set(mileage.filter((m) => m.fkSta === s.stationCode).map((m) => m.lineName)),
    ];
    if (lines.length > 0 && lines.every((n) => !includedLineNames.has(n))) {
      summary.stationsOnlyOnExcludedLines.push({ code: s.stationCode, name: s.stationName, lines });
    } else {
      issues.push(`車站 ${s.stationCode} ${s.stationName} 不在任何路線的里程資料中，未匯入`);
    }
  }

  const snapshotStations: NormalizedSnapshotInput["stations"] = [];
  for (const s of stations) {
    if (!usedCodes.has(s.stationCode)) continue;
    const position = parseTraGps(s.gps);
    if (!position)
      issues.push(`車站 ${s.stationCode} ${s.stationName} 的座標格式無法解析：「${s.gps ?? ""}」`);
    snapshotStations.push({
      externalId: s.stationCode,
      nameZh: s.stationName,
      nameEn: s.stationEName || null,
      address: s.stationAddrTw || null,
      position,
    });
  }

  const unknownTotal = new Set(Object.values(summary.unknownCodesByLine).flat()).size;
  if (unknownTotal > 0) {
    issues.push(
      `里程資料中有 ${unknownTotal} 個站碼在車站資料查不到，未建立為車站（站間里程仍依累積里程計算）；明細見報告附錄。`,
    );
  }

  const snapshot: NormalizedSnapshotInput = {
    sourceCode: "data-gov-tw",
    systemCode: "tra",
    sourceMeta: {
      adapter: "datagov-tra",
      rawDir: meta.rawDir ?? null,
      fetchedAt: meta.manifest?.fetchedAt ?? null,
      datasets: meta.manifest?.datasets ?? [],
    },
    stations: snapshotStations,
    lines: scope.lines.map((l) => ({ externalId: l.id, nameZh: l.source, lineKind: l.kind })),
    lineStations,
  };
  return { snapshot, issues, summary };
}

/** 報告附錄：資料來源、排除項目、查不到的站碼。 */
export function renderTraAppendix(summary: TraNormalizeSummary, manifest?: TraManifest): string {
  const out: string[] = ["", "## 附錄：政府資料開放平臺臺鐵資料", ""];
  if (manifest) {
    out.push(
      `下載時間：${manifest.fetchedAt}`,
      "",
      "| 資料集 | 提供機關 | 資料集更新 | SHA-256 |",
      "|---|---|---|---|",
    );
    for (const d of manifest.datasets) {
      out.push(
        `| [${d.title}](https://data.gov.tw/dataset/${d.datasetId}) | ${d.publisher} | ${d.modified ?? "查不到"} | \`${d.sha256.slice(0, 12)}…\` |`,
      );
    }
    out.push("");
  }
  out.push("### 不收錄的路線", "", "| 路線 | 里程資料站數 | 原因 |", "|---|---|---|");
  for (const l of summary.excludedLines)
    out.push(`| ${l.source} | ${l.stationCount} | ${l.reason} |`);
  out.push("", "### 依收錄範圍檔排除的站碼", "", "| 站碼 | 站名 | 原因 |", "|---|---|---|");
  for (const s of summary.excludedStations)
    out.push(`| ${s.code} | ${s.name ?? "（車站資料無此碼）"} | ${s.reason} |`);
  out.push(
    "",
    "### 只出現在不收錄路線的車站（未匯入）",
    "",
    "| 站碼 | 站名 | 路線 |",
    "|---|---|---|",
  );
  for (const s of summary.stationsOnlyOnExcludedLines)
    out.push(`| ${s.code} | ${s.name} | ${s.lines.join("、")} |`);
  out.push(
    "",
    "### 里程資料中查不到車站資料的站碼（未建立車站）",
    "",
    "| 路線 | 站碼 |",
    "|---|---|",
  );
  for (const [line, codes] of Object.entries(summary.unknownCodesByLine))
    out.push(`| ${line} | ${codes.join("、")} |`);
  out.push("");
  return out.join("\n");
}
