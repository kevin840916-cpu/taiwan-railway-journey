// 政府資料開放平臺（data.gov.tw）阿里山林業鐵路轉接器（D-49）。不需金鑰。
//
// 來源（農業部 林鐵處，政府資料開放授權條款第 1 版）：
//   - 林鐵處_林鐵車站基本資料  https://data.gov.tw/dataset/136446  站碼、站名、地址、經緯度
//   - 林鐵處_路線車站基本資料  https://data.gov.tw/dataset/139579  LineID、站序（無路線名稱、無里程）
//
// 雲端開發環境連不到 data.moa.gov.tw（B-7），原始檔由使用者提供並放在版控的
// data/sources/datagov-afr/（D-49）。路線名稱與收錄範圍由 data/review/afr-scope.yaml 決定，
// 名稱必須附官方佐證；出現範圍檔沒有的 LineID 時一律停下。
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import type { NormalizedSnapshotInput } from "../model.mts";

export const AFR_SOURCE_DIR = "data/sources/datagov-afr";

const SOURCE_NOTE =
  "使用者自 data.gov.tw 下載後提供（雲端環境無法連線 data.moa.gov.tw，B-7）；版控副本見 data/sources/datagov-afr/";

// ---------- 原始資料格式（依使用者 2026-12-15 提供的檔案） ----------

const idSchema = z.union([z.string(), z.number()]).transform((v) => String(v).trim());

export const afrStationRawSchema = z.array(
  z.object({
    StationID: idSchema,
    StationName_Zh_tw: z.string().trim().min(1),
    StationName_En: z.string().trim().optional(),
    PositionLatitude: z.string().trim().optional(),
    PositionLongitude: z.string().trim().optional(),
    StationAddress: z.string().trim().optional(),
    UpdateTime: z.string().optional(),
  }),
);

export const afrLineStationRawSchema = z.array(
  z.object({
    LineID: idSchema,
    Sequence: idSchema,
    StationID: idSchema,
    StationName_Zh_tw: z.string().trim().optional(),
    CumulativeDistance: z.string().optional(),
    UpdateTime: z.string().optional(),
  }),
);

// ---------- 收錄範圍（data/review/afr-scope.yaml） ----------

export const afrScopeSchema = z
  .object({
    system: z.literal("afr"),
    lines: z
      .array(
        z.object({
          sourceLineId: z.string().min(1),
          id: z.string().regex(/^[a-z0-9-]+$/),
          nameZh: z.string().min(1),
          kind: z.enum(["main", "branch"]),
          /** 路線名稱的官方佐證（資料本身沒有路線名稱） */
          evidence: z.string().min(10),
        }),
      )
      .default([]),
    /**
     * 開放資料站序不完整、改依官方其他資料（時刻表、票價表等）逐站列出的路線。
     * stations 為 StationID，依 seq 0 起的順序；replacesSourceLineId 指向被取代的 LineID，
     * 該 LineID 必須列在 excludedLines，且它的站序必須依相同順序出現在 stations 中（交叉檢查）。
     */
    curatedLines: z
      .array(
        z.object({
          id: z.string().regex(/^[a-z0-9-]+$/),
          nameZh: z.string().min(1),
          kind: z.enum(["main", "branch"]),
          stations: z.array(z.string().min(1)).min(2),
          /** 各站距起點的官方里程（公里），與 stations 一一對應；沒有官方里程就不填 */
          km: z.array(z.number().finite().min(0)).optional(),
          replacesSourceLineId: z.string().min(1).optional(),
          /** 站序與名稱的官方佐證（網址、適用日期、取得日期） */
          evidence: z.string().min(10),
        }),
      )
      .default([]),
    excludedLines: z
      .array(z.object({ sourceLineId: z.string().min(1), reason: z.string().min(2) }))
      .default([]),
    excludedStations: z
      .array(z.object({ code: z.string().min(1), reason: z.string().min(2) }))
      .default([]),
  })
  .superRefine((scope, ctx) => {
    const ids = [
      ...scope.lines.map((l) => l.sourceLineId),
      ...scope.excludedLines.map((l) => l.sourceLineId),
    ];
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({ code: "custom", message: "收錄範圍檔的 LineID 重複" });
    }
    const codes = [...scope.lines.map((l) => l.id), ...scope.curatedLines.map((l) => l.id)];
    if (new Set(codes).size !== codes.length) {
      ctx.addIssue({ code: "custom", message: "收錄範圍檔的路線 id 重複" });
    }
    const excluded = new Set(scope.excludedLines.map((l) => l.sourceLineId));
    for (const c of scope.curatedLines) {
      if (new Set(c.stations).size !== c.stations.length) {
        ctx.addIssue({ code: "custom", message: `整理路線 ${c.id} 的站碼重複` });
      }
      if (c.km) {
        if (c.km.length !== c.stations.length) {
          ctx.addIssue({
            code: "custom",
            message: `整理路線 ${c.id} 的 km 數量必須與 stations 相同`,
          });
        } else if (c.km.some((v, i) => i > 0 && v <= (c.km?.[i - 1] ?? 0))) {
          ctx.addIssue({ code: "custom", message: `整理路線 ${c.id} 的 km 必須沿站序遞增` });
        }
      }
      if (c.replacesSourceLineId && !excluded.has(c.replacesSourceLineId)) {
        ctx.addIssue({
          code: "custom",
          message: `整理路線 ${c.id} 取代的 LineID ${c.replacesSourceLineId} 必須列在 excludedLines`,
        });
      }
    }
  });
export type AfrScope = z.infer<typeof afrScopeSchema>;

export async function loadAfrScope(path = "data/review/afr-scope.yaml"): Promise<AfrScope> {
  return afrScopeSchema.parse(parseYaml(await readFile(path, "utf8")));
}

export type AfrManifest = {
  providedBy: string;
  providedOn: string;
  datasets: {
    key: string;
    file: string;
    datasetId: number;
    title: string;
    publisher: string;
    datasetModified: string | null;
    recordUpdateTime: string | null;
  }[];
};

export async function readAfrRaw(dir = AFR_SOURCE_DIR) {
  const read = async (name: string) =>
    JSON.parse(await readFile(join(dir, name), "utf8")) as unknown;
  return {
    stations: await read("stations.json"),
    lineStations: await read("line-stations.json"),
    manifest: (await read("manifest.json")) as AfrManifest,
  };
}

// ---------- 正規化 ----------

function parsePosition(lat?: string, lon?: string): { lon: number; lat: number } | null {
  if (!lat || !lon) return null;
  const la = Number(lat);
  const lo = Number(lon);
  return Number.isFinite(la) && Number.isFinite(lo) ? { lon: lo, lat: la } : null;
}

export type AfrNormalizeSummary = {
  /** 已匯入、但不在任何收錄路線上的車站 */
  stationsWithoutLine: { code: string; name: string }[];
  excludedStations: { code: string; name: string | null; reason: string }[];
  excludedLines: { sourceLineId: string; reason: string; stations: string[] }[];
  /** 路線資料的里程欄全部空白時為 true */
  noDistance: boolean;
};

export function normalizeAfr(
  raw: { stations: unknown; lineStations: unknown },
  scope: AfrScope,
  meta: { sourceDir?: string; manifest?: AfrManifest } = {},
): { snapshot: NormalizedSnapshotInput; issues: string[]; summary: AfrNormalizeSummary } {
  const stations = afrStationRawSchema.parse(raw.stations);
  const lineStations = afrLineStationRawSchema.parse(raw.lineStations);
  const issues: string[] = [];

  const byCode = new Map(stations.map((s) => [s.StationID, s]));
  if (byCode.size !== stations.length) throw new Error("林鐵車站資料的站碼重複");

  const sourceLineIds = [...new Set(lineStations.map((r) => r.LineID))];
  const known = new Set([
    ...scope.lines.map((l) => l.sourceLineId),
    ...scope.excludedLines.map((l) => l.sourceLineId),
  ]);
  const unknown = sourceLineIds.filter((id) => !known.has(id));
  if (unknown.length > 0) {
    throw new Error(
      `路線資料出現收錄範圍檔沒有的 LineID：${unknown.join("、")}。請先在 data/review/afr-scope.yaml 決定收錄或排除。`,
    );
  }
  for (const l of scope.lines) {
    if (!sourceLineIds.includes(l.sourceLineId)) {
      issues.push(`收錄範圍檔的 LineID ${l.sourceLineId}（${l.nameZh}）不在本次路線資料中`);
    }
  }

  const excludedCodes = new Map(scope.excludedStations.map((e) => [e.code, e.reason]));
  const nameOf = (code: string) => byCode.get(code)?.StationName_Zh_tw ?? `?${code}`;

  const snapshotLineStations: NormalizedSnapshotInput["lineStations"] = [];
  const onIncludedLine = new Set<string>();

  for (const line of scope.curatedLines) {
    for (const code of line.stations) {
      if (!byCode.has(code)) throw new Error(`整理路線 ${line.id} 的站碼 ${code} 在車站資料查不到`);
      if (excludedCodes.has(code)) {
        throw new Error(`整理路線 ${line.id} 經過已排除的站碼 ${code}，請先檢查收錄範圍檔`);
      }
    }
    if (line.replacesSourceLineId) {
      // 交叉檢查：開放資料的舊站序必須依相同順序出現在整理後的站序中（可以有新增的站，不可顛倒或遺漏）
      const old = lineStations
        .filter((r) => r.LineID === line.replacesSourceLineId)
        .sort((a, b) => Number(a.Sequence) - Number(b.Sequence))
        .map((r) => r.StationID);
      let i = 0;
      for (const code of line.stations) if (code === old[i]) i++;
      if (old.length === 0 || i !== old.length) {
        throw new Error(
          `整理路線 ${line.id} 與開放資料 LineID ${line.replacesSourceLineId} 的站序不一致：${old.map(nameOf).join("→")} 未依序出現在整理站序中`,
        );
      }
      const added = line.stations.filter((c) => !old.includes(c)).map(nameOf);
      if (added.length > 0) {
        issues.push(
          `${line.nameZh}：依官方資料整理站序，比開放資料 LineID ${line.replacesSourceLineId} 多出 ${added.join("、")}（交叉檢查通過）。`,
        );
      }
    }
    line.stations.forEach((code, seq) => {
      onIncludedLine.add(code);
      snapshotLineStations.push({
        lineExternalId: line.id,
        variant: "main",
        seq,
        stationExternalId: code,
        kmMarker: line.km?.[seq] ?? null,
      });
    });
  }
  for (const line of scope.lines) {
    const rows = lineStations
      .filter((r) => r.LineID === line.sourceLineId)
      .map((r) => ({ code: r.StationID, seq: Number(r.Sequence) }))
      .sort((a, b) => a.seq - b.seq);
    const seqs = rows.map((r) => r.seq);
    if (seqs.some((s) => !Number.isInteger(s)) || new Set(seqs).size !== seqs.length) {
      throw new Error(`LineID ${line.sourceLineId} 的站序（Sequence）格式錯誤或重複`);
    }
    for (const r of rows) {
      if (!byCode.has(r.code)) {
        throw new Error(`LineID ${line.sourceLineId} 的站碼 ${r.code} 在車站資料查不到`);
      }
      if (excludedCodes.has(r.code)) {
        throw new Error(
          `LineID ${line.sourceLineId} 經過已排除的站碼 ${r.code}，請先檢查收錄範圍檔`,
        );
      }
    }
    rows.forEach((r, seq) => {
      onIncludedLine.add(r.code);
      snapshotLineStations.push({
        lineExternalId: line.id,
        variant: "main",
        seq,
        stationExternalId: r.code,
        kmMarker: null,
      });
    });
  }

  const snapshotStations: NormalizedSnapshotInput["stations"] = [];
  const summary: AfrNormalizeSummary = {
    stationsWithoutLine: [],
    excludedStations: scope.excludedStations.map((e) => ({
      code: e.code,
      name: byCode.get(e.code)?.StationName_Zh_tw ?? null,
      reason: e.reason,
    })),
    excludedLines: scope.excludedLines.map((e) => ({
      sourceLineId: e.sourceLineId,
      reason: e.reason,
      stations: lineStations
        .filter((r) => r.LineID === e.sourceLineId)
        .sort((a, b) => Number(a.Sequence) - Number(b.Sequence))
        .map((r) => nameOf(r.StationID)),
    })),
    noDistance: lineStations.every((r) => !r.CumulativeDistance?.trim()),
  };

  for (const s of stations) {
    if (excludedCodes.has(s.StationID)) continue;
    const position = parsePosition(s.PositionLatitude, s.PositionLongitude);
    if (!position) issues.push(`車站 ${s.StationID} ${s.StationName_Zh_tw} 的座標無法解析`);
    if (!onIncludedLine.has(s.StationID)) {
      summary.stationsWithoutLine.push({ code: s.StationID, name: s.StationName_Zh_tw });
    }
    snapshotStations.push({
      externalId: s.StationID,
      nameZh: s.StationName_Zh_tw,
      nameEn: s.StationName_En || null,
      address: s.StationAddress || null,
      position,
      sourceNote: SOURCE_NOTE,
    });
  }

  if (summary.noDistance) {
    issues.push(
      "路線資料的累積里程（CumulativeDistance）全部空白：除範圍檔附官方里程的整理路線外，路段長度標示為無官方里程，不自行估算。",
    );
  }
  if (summary.stationsWithoutLine.length > 0) {
    issues.push(
      `${summary.stationsWithoutLine.length} 座車站已匯入但不在任何收錄路線上：${summary.stationsWithoutLine
        .map((s) => s.name)
        .join("、")}。`,
    );
  }

  const snapshot: NormalizedSnapshotInput = {
    sourceCode: "data-gov-tw",
    systemCode: "afr",
    sourceMeta: {
      adapter: "datagov-afr",
      sourceDir: meta.sourceDir ?? null,
      providedBy: meta.manifest?.providedBy ?? null,
      providedOn: meta.manifest?.providedOn ?? null,
      datasets: meta.manifest?.datasets ?? [],
    },
    stations: snapshotStations,
    lines: [...scope.curatedLines, ...scope.lines].map((l) => ({
      externalId: l.id,
      nameZh: l.nameZh,
      lineKind: l.kind,
    })),
    lineStations: snapshotLineStations,
  };
  return { snapshot, issues, summary };
}

/** 報告附錄：資料來源、排除項目、未掛路線的車站。 */
export function renderAfrAppendix(summary: AfrNormalizeSummary, manifest?: AfrManifest): string {
  const out: string[] = ["", "## 附錄：政府資料開放平臺阿里山林業鐵路資料", ""];
  if (manifest) {
    out.push(
      `提供方式：${manifest.providedBy === "user" ? "使用者下載後提供" : manifest.providedBy}（${manifest.providedOn}）`,
      "",
      "| 資料集 | 提供機關 | 資料集更新 | 資料內更新時間 |",
      "|---|---|---|---|",
    );
    for (const d of manifest.datasets) {
      out.push(
        `| [${d.title}](https://data.gov.tw/dataset/${d.datasetId}) | ${d.publisher} | ${d.datasetModified ?? "—"} | ${d.recordUpdateTime ?? "—"} |`,
      );
    }
    out.push("");
  }
  out.push("### 不收錄的路線", "", "| LineID | 資料中的站序 | 原因 |", "|---|---|---|");
  for (const l of summary.excludedLines) {
    out.push(`| ${l.sourceLineId} | ${l.stations.join(" → ")} | ${l.reason} |`);
  }
  out.push("", "### 依收錄範圍檔排除的站碼", "", "| 站碼 | 站名 | 原因 |", "|---|---|---|");
  for (const s of summary.excludedStations)
    out.push(`| ${s.code} | ${s.name ?? "—"} | ${s.reason} |`);
  out.push("", "### 已匯入但不在收錄路線上的車站", "", "| 站碼 | 站名 |", "|---|---|");
  for (const s of summary.stationsWithoutLine) out.push(`| ${s.code} | ${s.name} |`);
  out.push("");
  return out.join("\n");
}
