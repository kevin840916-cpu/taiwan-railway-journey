// OpenStreetMap 轉接器（D-50）：高鐵、捷運、輕軌共用。
//
// 流程：
//   1. `osm-fetch <system>`：以 data/review/<system>-scope.yaml 內的 Overpass 查詢擷取資料，
//      只保留必要欄位，存到 data/sources/osm-<system>/（ODbL，依使用者決定進版控）。
//   2. `osm <system> [--apply]`：依範圍檔把 OSM 元素對應到官方車站代碼與站序，再交給 apply.mts。
//
// 車站代碼、站名、站序以範圍檔為準（必須附官方佐證）；OSM 只提供座標與英文名。
// OSM 的站名必須與範圍檔的官方站名相同，不同時停下（可在範圍檔用 osmName 註明差異）。
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import type { NormalizedSnapshotInput } from "../model.mts";

/** 雲端開發環境目前唯一連得到的 Overpass 鏡像（2026-12-15 實測）；可用環境變數覆寫。 */
export const DEFAULT_OVERPASS_URL = "https://maps.mail.ru/osm/tools/overpass/api/interpreter";

export const osmSourceDir = (system: string) => `data/sources/osm-${system}`;
export const osmScopePath = (system: string) => `data/review/${system}-scope.yaml`;

/** 保留的 OSM 標籤（其餘丟棄，避免存入不需要的資料）。 */
const KEPT_TAGS = [
  "name",
  "name:zh",
  "name:en",
  "official_name",
  "operator",
  "network",
  "railway",
  "public_transport",
  "station",
  "ref",
  "wikidata",
  "start_date",
  "opening_date",
] as const;

// ---------- OSM 元素 ----------

export const osmElementSchema = z.object({
  type: z.enum(["node", "way", "relation"]),
  id: z.number().int().positive(),
  lat: z.number().finite().optional(),
  lon: z.number().finite().optional(),
  center: z.object({ lat: z.number().finite(), lon: z.number().finite() }).optional(),
  tags: z.record(z.string(), z.string()).default({}),
});
export type OsmElement = z.infer<typeof osmElementSchema>;

export const osmElementsSchema = z.array(osmElementSchema);

export function osmRef(e: Pick<OsmElement, "type" | "id">): string {
  return `${e.type}/${e.id}`;
}

/** 把 Overpass 回應精簡成需要的欄位，並依 type/id 排序（同內容產生同檔案）。 */
export function trimOverpass(response: unknown): OsmElement[] {
  const parsed = z.object({ elements: z.array(z.record(z.string(), z.unknown())) }).parse(response);
  const out: OsmElement[] = [];
  for (const raw of parsed.elements) {
    const e = osmElementSchema.parse(raw);
    const tags: Record<string, string> = {};
    for (const k of KEPT_TAGS) if (e.tags[k] !== undefined) tags[k] = e.tags[k];
    out.push({
      type: e.type,
      id: e.id,
      ...(e.lat !== undefined && e.lon !== undefined ? { lat: e.lat, lon: e.lon } : {}),
      ...(e.center ? { center: e.center } : {}),
      tags,
    });
  }
  const order = { node: 0, way: 1, relation: 2 } as const;
  return out.sort((a, b) => order[a.type] - order[b.type] || a.id - b.id);
}

export function positionOf(e: OsmElement): { lon: number; lat: number } | null {
  if (e.lat !== undefined && e.lon !== undefined) return { lon: e.lon, lat: e.lat };
  if (e.center) return { lon: e.center.lon, lat: e.center.lat };
  return null;
}

// ---------- 範圍檔 ----------

const codeSchema = z.string().regex(/^[a-z0-9-]+$/);

export const osmScopeSchema = z
  .object({
    system: z.string().regex(/^[a-z0-9-]+$/),
    /** 擷取用的 Overpass QL（需輸出 tags 與 center） */
    overpassQuery: z.string().min(20),
    stations: z
      .array(
        z.object({
          /** 外部代碼（官方車站代碼；決定車站 code，寫入後不要改） */
          id: codeSchema,
          /** OSM 元素，例如 node/123 */
          osm: z.string().regex(/^(node|way|relation)\/\d+$/),
          /** 官方站名 */
          nameZh: z.string().min(1),
          /** OSM 站名與官方站名不同時填 OSM 的寫法（需說明時寫在 YAML 註解） */
          osmName: z.string().min(1).optional(),
          /**
           * OSM 的 name:en 過時或錯誤時覆寫：填官方英文名；查不到官方寫法時填 null（不顯示英文名，不自行翻譯）。
           * 理由寫在 YAML 註解。
           */
          nameEn: z.string().min(1).nullable().optional(),
        }),
      )
      .min(1),
    lines: z
      .array(
        z.object({
          id: codeSchema,
          nameZh: z.string().min(1),
          kind: z.enum(["main", "branch", "loop"]),
          isLoop: z.boolean().default(false),
          /** 站序（stations 的 id），seq 0 起 */
          stations: z.array(codeSchema).min(2),
          /**
           * 同一路線的其他分岔型態（BR-14），例如中和新蘆線的蘆洲端。
           * stations 是 variant `main`；每個型態從起點各自連續編號。
           */
          variants: z
            .array(
              z.object({
                id: codeSchema.refine((v) => v !== "main", "variant 不可為 main"),
                stations: z.array(codeSchema).min(2),
              }),
            )
            .default([]),
          /** 站序與名稱的官方佐證 */
          evidence: z.string().min(10),
        }),
      )
      .min(1),
    /** 查詢會抓到、但確定不收錄的 OSM 元素 */
    ignoredOsm: z
      .array(
        z.object({
          osm: z.string().regex(/^(node|way|relation)\/\d+$/),
          reason: z.string().min(2),
        }),
      )
      .default([]),
  })
  .superRefine((scope, ctx) => {
    const ids = scope.stations.map((s) => s.id);
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", message: "車站 id 重複" });
    const osm = [...scope.stations.map((s) => s.osm), ...scope.ignoredOsm.map((s) => s.osm)];
    if (new Set(osm).size !== osm.length) ctx.addIssue({ code: "custom", message: "OSM 元素重複" });
    const lineIds = scope.lines.map((l) => l.id);
    if (new Set(lineIds).size !== lineIds.length) {
      ctx.addIssue({ code: "custom", message: "路線 id 重複" });
    }
    const known = new Set(ids);
    for (const l of scope.lines) {
      const variantIds = l.variants.map((v) => v.id);
      if (new Set(variantIds).size !== variantIds.length) {
        ctx.addIssue({ code: "custom", message: `路線 ${l.id} 的 variant 重複` });
      }
      for (const v of [{ id: "main", stations: l.stations }, ...l.variants]) {
        const label = v.id === "main" ? `路線 ${l.id}` : `路線 ${l.id}（${v.id}）`;
        for (const s of v.stations) {
          if (!known.has(s)) {
            ctx.addIssue({ code: "custom", message: `${label} 的車站 ${s} 不在 stations` });
          }
        }
        if (new Set(v.stations).size !== v.stations.length && !l.isLoop) {
          ctx.addIssue({ code: "custom", message: `${label} 的站序重複` });
        }
      }
    }
  });
export type OsmScope = z.infer<typeof osmScopeSchema>;

export async function loadOsmScope(system: string, path = osmScopePath(system)): Promise<OsmScope> {
  const scope = osmScopeSchema.parse(parseYaml(await readFile(path, "utf8")));
  if (scope.system !== system) throw new Error(`範圍檔 ${path} 的 system 不是 ${system}`);
  return scope;
}

// ---------- 擷取與讀取 ----------

export type OsmManifest = {
  system: string;
  fetchedAt: string;
  endpoint: string;
  /** Overpass 回應中的資料時間（osm3s.timestamp_osm_base） */
  osmBaseTimestamp: string | null;
  query: string;
  elementCount: number;
  sha256: string;
  license: string;
  attribution: string;
};

/** 送出 Overpass 查詢；公用鏡像忙碌時常回 429／502／503／504：最多重試 3 次，間隔 15、30、60 秒 */
export async function postOverpass(
  query: string,
): Promise<{ endpoint: string; body: { osm3s?: { timestamp_osm_base?: string } } }> {
  const endpoint = process.env.OVERPASS_URL ?? DEFAULT_OVERPASS_URL;
  const retryable = new Set([429, 502, 503, 504]);
  let res: Response | undefined;
  for (let attempt = 0; attempt <= 3; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 15_000 * 2 ** (attempt - 1)));
    res = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ data: query }).toString(),
    });
    if (res.ok || !retryable.has(res.status)) break;
    console.warn(`Overpass 回應 HTTP ${res.status}，稍後重試（第 ${attempt + 1} 次）`);
  }
  if (!res?.ok) throw new Error(`Overpass 擷取失敗：HTTP ${res?.status}（${endpoint}）`);
  return { endpoint, body: (await res.json()) as { osm3s?: { timestamp_osm_base?: string } } };
}

export async function fetchOsm(system: string, now = new Date()): Promise<string> {
  const scope = await loadOsmScope(system);
  const { endpoint, body } = await postOverpass(scope.overpassQuery);
  const elements = trimOverpass(body);
  if (elements.length === 0) throw new Error("Overpass 沒有回傳任何元素，請檢查查詢或鏡像狀態");
  const text = `${JSON.stringify(elements, null, 1)}\n`;
  const dir = osmSourceDir(system);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "elements.json"), text);
  const manifest: OsmManifest = {
    system,
    fetchedAt: now.toISOString(),
    endpoint,
    osmBaseTimestamp: body.osm3s?.timestamp_osm_base ?? null,
    query: scope.overpassQuery,
    elementCount: elements.length,
    sha256: createHash("sha256").update(text).digest("hex"),
    license: "Open Database License (ODbL) 1.0 — https://www.openstreetmap.org/copyright",
    attribution: "© OpenStreetMap contributors",
  };
  await writeFile(join(dir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  return dir;
}

export async function readOsmSource(system: string, dir = osmSourceDir(system)) {
  const read = async (name: string) =>
    JSON.parse(await readFile(join(dir, name), "utf8")) as unknown;
  return {
    elements: osmElementsSchema.parse(await read("elements.json")),
    manifest: (await read("manifest.json")) as OsmManifest,
  };
}

// ---------- 正規化 ----------

export type OsmNormalizeSummary = {
  /** 查詢抓到、但範圍檔沒有對應也沒有排除的 OSM 元素（可能是新車站） */
  unmappedOsm: { osm: string; name: string | null }[];
  ignoredOsm: { osm: string; name: string | null; reason: string }[];
  /** 範圍檔有、但 OSM 名稱與官方站名不同（已在範圍檔註明） */
  nameDiffs: { id: string; nameZh: string; osmName: string }[];
};

export function normalizeOsm(
  elements: OsmElement[],
  scope: OsmScope,
  meta: { manifest?: OsmManifest } = {},
): { snapshot: NormalizedSnapshotInput; issues: string[]; summary: OsmNormalizeSummary } {
  const issues: string[] = [];
  const byRef = new Map(elements.map((e) => [osmRef(e), e]));
  const summary: OsmNormalizeSummary = { unmappedOsm: [], ignoredOsm: [], nameDiffs: [] };

  const stations: NormalizedSnapshotInput["stations"] = [];
  for (const s of scope.stations) {
    const e = byRef.get(s.osm);
    if (!e) throw new Error(`車站 ${s.id}（${s.nameZh}）對應的 OSM 元素 ${s.osm} 不在擷取資料中`);
    const osmName = e.tags.name ?? null;
    const expected = s.osmName ?? s.nameZh;
    if (osmName !== expected) {
      throw new Error(
        `車站 ${s.id}：OSM ${s.osm} 的名稱是「${osmName ?? "（無）"}」，與範圍檔的「${expected}」不同，請先檢查對應是否正確`,
      );
    }
    if (s.osmName) summary.nameDiffs.push({ id: s.id, nameZh: s.nameZh, osmName: s.osmName });
    const position = positionOf(e);
    if (!position) issues.push(`車站 ${s.id} ${s.nameZh} 的 OSM 元素沒有座標`);
    stations.push({
      externalId: s.id,
      nameZh: s.nameZh,
      nameEn: s.nameEn !== undefined ? s.nameEn : (e.tags["name:en"] ?? null),
      address: null,
      position,
      sourceNote: `座標與英文名取自 OpenStreetMap ${s.osm}（© OpenStreetMap contributors，ODbL）；站名、站序依官方資料（見 data/review/${scope.system}-scope.yaml）`,
    });
  }

  const mapped = new Set(scope.stations.map((s) => s.osm));
  const ignored = new Map(scope.ignoredOsm.map((i) => [i.osm, i.reason]));
  for (const e of elements) {
    const ref = osmRef(e);
    if (mapped.has(ref)) continue;
    const reason = ignored.get(ref);
    if (reason) summary.ignoredOsm.push({ osm: ref, name: e.tags.name ?? null, reason });
    else summary.unmappedOsm.push({ osm: ref, name: e.tags.name ?? null });
  }
  for (const ref of ignored.keys()) {
    if (!byRef.has(ref)) issues.push(`範圍檔排除的 OSM 元素 ${ref} 已不在擷取資料中`);
  }
  if (summary.unmappedOsm.length > 0) {
    issues.push(
      `OSM 查詢抓到 ${summary.unmappedOsm.length} 個範圍檔沒有對應的元素：${summary.unmappedOsm
        .map((u) => `${u.name ?? "（無名）"}（${u.osm}）`)
        .join("、")}。請確認是否為新車站，並在範圍檔收錄或排除。`,
    );
  }

  const lineStations: NormalizedSnapshotInput["lineStations"] = [];
  for (const line of scope.lines) {
    for (const v of [{ id: "main", stations: line.stations }, ...line.variants]) {
      v.stations.forEach((id, seq) => {
        lineStations.push({
          lineExternalId: line.id,
          variant: v.id,
          seq,
          stationExternalId: id,
          kmMarker: null,
        });
      });
    }
  }
  issues.push("OpenStreetMap 沒有官方里程：路段長度暫時空白（之後以線型估算，D-50）。");

  const snapshot: NormalizedSnapshotInput = {
    sourceCode: "osm",
    systemCode: scope.system,
    sourceMeta: {
      adapter: "osm",
      endpoint: meta.manifest?.endpoint ?? null,
      osmBaseTimestamp: meta.manifest?.osmBaseTimestamp ?? null,
      fetchedAt: meta.manifest?.fetchedAt ?? null,
      sha256: meta.manifest?.sha256 ?? null,
    },
    stations,
    lines: scope.lines.map((l) => ({
      externalId: l.id,
      nameZh: l.nameZh,
      lineKind: l.kind,
      isLoop: l.isLoop,
    })),
    lineStations,
  };
  return { snapshot, issues, summary };
}

export function renderOsmAppendix(
  scope: OsmScope,
  summary: OsmNormalizeSummary,
  manifest?: OsmManifest,
): string {
  const out: string[] = ["", `## 附錄：OpenStreetMap（${scope.system}）`, ""];
  if (manifest) {
    out.push(
      `- 擷取時間：${manifest.fetchedAt}；OSM 資料時間：${manifest.osmBaseTimestamp ?? "—"}`,
      `- 鏡像：${manifest.endpoint}`,
      `- 元素數：${manifest.elementCount}；sha256：\`${manifest.sha256.slice(0, 16)}…\``,
      `- 授權：${manifest.license}；${manifest.attribution}`,
      "",
    );
  }
  out.push("### 路線與站序", "");
  const nameOf = new Map(scope.stations.map((s) => [s.id, s.nameZh]));
  for (const l of scope.lines) {
    out.push(
      `- **${l.nameZh}**（\`${l.id}\`，${l.stations.length} 站）：${l.stations.map((s) => nameOf.get(s)).join(" → ")}`,
    );
    for (const v of l.variants) {
      out.push(
        `  - 分岔型態 \`${v.id}\`（${v.stations.length} 站）：${v.stations.map((s) => nameOf.get(s)).join(" → ")}`,
      );
    }
  }
  out.push("", "### 車站對應", "", "| 代碼 | 官方站名 | OSM 元素 |", "|---|---|---|");
  for (const s of scope.stations) out.push(`| ${s.id} | ${s.nameZh} | ${s.osm} |`);
  const enOverrides = scope.stations.filter((s) => s.nameEn !== undefined);
  if (enOverrides.length > 0) {
    out.push("", "### 英文名以官方覆寫", "", "| 代碼 | 官方站名 | 英文名 |", "|---|---|---|");
    for (const s of enOverrides)
      out.push(`| ${s.id} | ${s.nameZh} | ${s.nameEn ?? "（不顯示）"} |`);
  }
  if (summary.nameDiffs.length > 0) {
    out.push("", "### OSM 站名與官方不同（已註明）", "", "| 代碼 | 官方 | OSM |", "|---|---|---|");
    for (const d of summary.nameDiffs) out.push(`| ${d.id} | ${d.nameZh} | ${d.osmName} |`);
  }
  if (summary.ignoredOsm.length > 0) {
    out.push("", "### 排除的 OSM 元素", "", "| 元素 | 名稱 | 原因 |", "|---|---|---|");
    for (const i of summary.ignoredOsm) out.push(`| ${i.osm} | ${i.name ?? "—"} | ${i.reason} |`);
  }
  if (summary.unmappedOsm.length > 0) {
    out.push("", "### 未對應的 OSM 元素（需人工決定）", "", "| 元素 | 名稱 |", "|---|---|");
    for (const u of summary.unmappedOsm) out.push(`| ${u.osm} | ${u.name ?? "—"} |`);
  }
  out.push("");
  return out.join("\n");
}
