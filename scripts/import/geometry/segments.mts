// Phase 3B 路段線型（D-60）：擷取 OSM 軌道 → 計算每個路段的線型與長度 → 寫入資料庫。
//
//   npm run import -- geometry-fetch <system>   依 data/review/geometry-queries.yaml 擷取軌道 way，存 data/cache/（不進版控）
//   npm run import -- geometry-build <system>   以容器資料庫的車站與路段計算線型，寫 data/sources/osm-geometry/<system>/（進版控）
//   npm run import -- geometry <system> [--apply]  把上一步的線型寫入 rail.segments（預設 dry-run）
//
// 長度規則（BR-13）：官方里程不覆寫；只有 length_source = none 的路段補上 geometry 長度。
// 不符合品質門檻的路段不產生線型，地圖維持直線、長度維持原狀。
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type pg from "pg";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import { postOverpass } from "../osm/osm.mts";
import {
  buildGraph,
  PARALLEL_TRACK_M,
  haversine,
  type LonLat,
  type OsmWay,
  round6,
  shortestPath,
  simplify,
} from "./graph.mts";

export const GEOMETRY_CONFIG_FILE = "data/review/geometry-queries.yaml";
export const geometryCacheFile = (system: string) => `data/cache/osm-geometry/${system}.json`;
export const geometrySourceDir = (system: string) => `data/sources/osm-geometry/${system}`;
const LICENSE = "Open Database License (ODbL) 1.0 — https://www.openstreetmap.org/copyright";
const ATTRIBUTION = "© OpenStreetMap contributors";

// ---------- 設定 ----------

const systemConfigSchema = z.object({
  query: z.string().min(1),
  /** 車站到軌道的最大吸附距離（公尺） */
  maxSnapM: z.number().positive().default(300),
  /** 路徑長度上限＝直線距離 × maxDetour ＋ 500 公尺 */
  maxDetour: z.number().min(1).default(2.5),
  /** 精簡容差（公尺），只影響畫面用的線型，不影響長度 */
  toleranceM: z.number().positive().default(5),
  /**
   * 車站同時吸附「最近軌道 ＋ 這個距離」內的所有軌道（複線各股道）。
   * 螺旋線、之字形折返等同一條線多次經過車站附近時要調小，否則會跨過不同高度的軌道抄捷徑。
   */
  parallelTrackM: z.number().min(0).default(PARALLEL_TRACK_M),
  evidence: z.string().optional(),
});
const configSchema = z.object({ systems: z.record(z.string(), systemConfigSchema) });
export type GeometrySystemConfig = z.infer<typeof systemConfigSchema>;

export async function loadGeometryConfig(
  system: string,
  file = GEOMETRY_CONFIG_FILE,
): Promise<GeometrySystemConfig> {
  const cfg = configSchema.parse(parseYaml(await readFile(file, "utf8")));
  const sys = cfg.systems[system];
  if (!sys) throw new Error(`${file} 沒有 ${system} 的線型查詢設定`);
  return sys;
}

// ---------- 擷取（不進版控） ----------

const cacheSchema = z.object({
  system: z.string(),
  fetchedAt: z.string(),
  endpoint: z.string(),
  osmBaseTimestamp: z.string().nullable(),
  query: z.string(),
  ways: z.array(
    z.object({
      id: z.number().int(),
      nodes: z.array(z.number().int()).min(2),
      geometry: z.array(z.tuple([z.number(), z.number()])).min(2),
      service: z.string().optional(),
    }),
  ),
});
export type GeometryCache = z.infer<typeof cacheSchema>;

/** Overpass `out body geom` 回應 → 只保留建圖需要的欄位 */
export function trimWays(body: unknown): OsmWay[] {
  const elements = (body as { elements?: unknown[] }).elements ?? [];
  const ways: OsmWay[] = [];
  for (const e of elements as {
    type?: string;
    id?: number;
    nodes?: number[];
    geometry?: ({ lon: number; lat: number } | null)[];
    tags?: Record<string, string>;
  }[]) {
    if (e.type !== "way" || !e.nodes || !e.geometry || e.id === undefined) continue;
    if (e.nodes.length !== e.geometry.length || e.geometry.some((g) => !g)) continue;
    ways.push({
      id: e.id,
      nodes: e.nodes,
      geometry: e.geometry.map((g) => round6([g!.lon, g!.lat])),
      ...(e.tags?.service ? { service: e.tags.service } : {}),
    });
  }
  return ways.sort((a, b) => a.id - b.id);
}

export async function fetchGeometry(system: string, now = new Date()): Promise<string> {
  const cfg = await loadGeometryConfig(system);
  const { endpoint, body } = await postOverpass(cfg.query);
  const ways = trimWays(body);
  if (ways.length === 0) throw new Error("Overpass 沒有回傳任何軌道，請檢查查詢或鏡像狀態");
  const cache: GeometryCache = {
    system,
    fetchedAt: now.toISOString(),
    endpoint,
    osmBaseTimestamp: body.osm3s?.timestamp_osm_base ?? null,
    query: cfg.query,
    ways,
  };
  const file = geometryCacheFile(system);
  await mkdir("data/cache/osm-geometry", { recursive: true });
  await writeFile(file, JSON.stringify(cache));
  return `${file}（${ways.length} 條 way）`;
}

export async function readGeometryCache(system: string): Promise<GeometryCache> {
  const file = geometryCacheFile(system);
  const text = await readFile(file, "utf8").catch(() => {
    throw new Error(`找不到 ${file}，請先執行 geometry-fetch ${system}`);
  });
  return cacheSchema.parse(JSON.parse(text));
}

// ---------- 計算（純函式） ----------

export type GeometryInput = {
  stations: { code: string; nameZh: string; lon: number; lat: number }[];
  segments: { a: string; b: string; lengthM: number | null; lengthSource: string }[];
  ways: OsmWay[];
};

export type SegmentFeature = {
  type: "Feature";
  properties: { a: string; b: string; lengthM: number; snapA: number; snapB: number };
  geometry: { type: "LineString"; coordinates: LonLat[] };
};

export type SegmentFailure = { a: string; b: string; reason: string };
export type OfficialComparison = {
  a: string;
  b: string;
  officialM: number;
  geometryM: number;
  /** 兩站座標的直線距離：官方里程比它還短時，代表車站座標與里程起算點不一致 */
  straightM: number;
  diffPct: number;
};

export type GeometryResult = {
  features: SegmentFeature[];
  failures: SegmentFailure[];
  comparisons: OfficialComparison[];
  snapFailures: { code: string; distanceM: number | null }[];
  snapDistances: number[];
  /** 線型中有接近 180° 的折返（列車不可能這樣走），可能經由站場軌道繞行，需人工確認 */
  reversals: { a: string; b: string; at: LonLat }[];
};

/** 找出線型中的折返點：前後兩段都 ≥ minLegM 且轉角 > 150° */
export function findReversal(coords: LonLat[], minLegM = 50): LonLat | null {
  for (let i = 1; i < coords.length - 1; i++) {
    const [p, q, r] = [coords[i - 1], coords[i], coords[i + 1]];
    if (haversine(p, q) < minLegM || haversine(q, r) < minLegM) continue;
    const k = Math.cos((q[1] * Math.PI) / 180);
    const ux = (q[0] - p[0]) * k;
    const uy = q[1] - p[1];
    const vx = (r[0] - q[0]) * k;
    const vy = r[1] - q[1];
    const cos = (ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy));
    if (cos < Math.cos((150 * Math.PI) / 180)) return q;
  }
  return null;
}

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

export function computeSegmentGeometries(
  input: GeometryInput,
  cfg: Pick<GeometrySystemConfig, "maxSnapM" | "maxDetour" | "toleranceM"> &
    Partial<Pick<GeometrySystemConfig, "parallelTrackM">>,
): GeometryResult {
  const used = new Set(input.segments.flatMap((s) => [s.a, s.b]));
  const stations = input.stations.filter((s) => used.has(s.code));
  const { graph, snaps } = buildGraph(
    input.ways,
    stations,
    cfg.maxSnapM,
    cfg.parallelTrackM ?? PARALLEL_TRACK_M,
  );
  const byCode = new Map(stations.map((s) => [s.code, s]));
  const features: SegmentFeature[] = [];
  const failures: SegmentFailure[] = [];
  const comparisons: OfficialComparison[] = [];
  const reversals: GeometryResult["reversals"] = [];

  const segments = [...input.segments].sort((x, y) =>
    pairKey(x.a, x.b).localeCompare(pairKey(y.a, y.b)),
  );
  for (const seg of segments) {
    const [a, b] = seg.a < seg.b ? [seg.a, seg.b] : [seg.b, seg.a];
    const sa = snaps.get(a);
    const sb = snaps.get(b);
    const pa = byCode.get(a);
    const pb = byCode.get(b);
    if (!pa || !pb) {
      failures.push({ a, b, reason: "車站沒有座標" });
      continue;
    }
    if (!sa?.node || !sb?.node) {
      const which = [!sa?.node ? a : null, !sb?.node ? b : null].filter(Boolean).join("、");
      failures.push({ a, b, reason: `車站離軌道超過 ${cfg.maxSnapM} 公尺：${which}` });
      continue;
    }
    const straight = haversine([pa.lon, pa.lat], [pb.lon, pb.lat]);
    const limit = straight * cfg.maxDetour + 500;
    const path = shortestPath(graph, sa.node, sb.node, limit);
    if (!path) {
      failures.push({
        a,
        b,
        reason: `軌道上找不到 ${Math.round(limit)} 公尺內的路徑（直線 ${Math.round(straight)} 公尺）`,
      });
      continue;
    }
    const lengthM = Math.round(path.lengthM);
    if (lengthM <= 0) {
      failures.push({ a, b, reason: "兩站吸附到同一點，無法計算長度" });
      continue;
    }
    const coordinates = simplify(path.coords, cfg.toleranceM).map(round6);
    const reversal = findReversal(coordinates);
    if (reversal) reversals.push({ a, b, at: reversal });
    features.push({
      type: "Feature",
      properties: { a, b, lengthM, snapA: sa.distanceM ?? 0, snapB: sb.distanceM ?? 0 },
      geometry: { type: "LineString", coordinates },
    });
    if (seg.lengthSource === "official" && seg.lengthM) {
      comparisons.push({
        a,
        b,
        officialM: seg.lengthM,
        geometryM: lengthM,
        straightM: Math.round(straight),
        diffPct: ((lengthM - seg.lengthM) / seg.lengthM) * 100,
      });
    }
  }
  const snapFailures = [...snaps.entries()]
    .filter(([, s]) => !s.node)
    .map(([code, s]) => ({ code, distanceM: s.distanceM }));
  const snapDistances = [...snaps.values()]
    .filter((s) => s.node)
    .map((s) => s.distanceM ?? 0)
    .sort((x, y) => x - y);
  return { features, failures, comparisons, snapFailures, snapDistances, reversals };
}

// ---------- 版控檔 ----------

export type SegmentCollection = {
  type: "FeatureCollection";
  properties: {
    system: string;
    osmBaseTimestamp: string | null;
    fetchedAt: string;
    query: string;
    maxSnapM: number;
    maxDetour: number;
    toleranceM: number;
    parallelTrackM: number;
    license: string;
    attribution: string;
  };
  features: SegmentFeature[];
};

const collectionSchema = z.object({
  type: z.literal("FeatureCollection"),
  properties: z.object({ system: z.string(), osmBaseTimestamp: z.string().nullable() }).loose(),
  features: z.array(
    z.object({
      type: z.literal("Feature"),
      properties: z.object({
        a: z.string(),
        b: z.string(),
        lengthM: z.number().int().positive(),
        snapA: z.number(),
        snapB: z.number(),
      }),
      geometry: z.object({
        type: z.literal("LineString"),
        coordinates: z.array(z.tuple([z.number(), z.number()])).min(2),
      }),
    }),
  ),
});

/** 每段一行，方便在 GitHub 上看差異 */
export function serializeCollection(c: SegmentCollection): string {
  const head = JSON.stringify({ type: c.type, properties: c.properties }, null, 1).slice(0, -2);
  const lines = c.features.map((f) => JSON.stringify(f));
  return `${head},\n "features": [\n${lines.join(",\n")}\n ]\n}\n`;
}

export async function writeGeometrySource(c: SegmentCollection): Promise<string> {
  const dir = geometrySourceDir(c.properties.system);
  await mkdir(dir, { recursive: true });
  const file = join(dir, "segments.geojson");
  await writeFile(file, serializeCollection(c));
  await writeFile(
    join(dir, "README.md"),
    [
      `# ${c.properties.system} 路段線型（OpenStreetMap 衍生資料）`,
      "",
      "由 `npm run import -- geometry-build " +
        c.properties.system +
        "` 產生：OSM 軌道路網上兩站之間的最短路徑，經 Douglas–Peucker 精簡（D-60）。",
      "`lengthM` 以未精簡的路徑計算；`snapA`、`snapB` 為車站到軌道的距離（公尺）。",
      "",
      `- OSM 資料時間：${c.properties.osmBaseTimestamp ?? "未知"}`,
      `- 授權：${LICENSE}`,
      `- 出處：${ATTRIBUTION}`,
      "",
      "本檔依 ODbL 以相同授權提供。",
      "",
    ].join("\n"),
  );
  return file;
}

export async function readGeometrySource(system: string): Promise<SegmentCollection> {
  const file = join(geometrySourceDir(system), "segments.geojson");
  const text = await readFile(file, "utf8").catch(() => {
    throw new Error(`找不到 ${file}，請先執行 geometry-build ${system}`);
  });
  return collectionSchema.parse(JSON.parse(text)) as SegmentCollection;
}

// ---------- 資料庫 ----------

export async function loadGeometryInput(
  client: pg.ClientBase,
  system: string,
): Promise<Omit<GeometryInput, "ways">> {
  const st = await client.query<{ code: string; name_zh: string; lon: number; lat: number }>(
    `select s.code, s.name_zh,
            extensions.st_x(ss.geom::extensions.geometry) as lon,
            extensions.st_y(ss.geom::extensions.geometry) as lat
       from rail.stations s
       join rail.systems y on y.id = s.system_id
       join rail.station_sites ss on ss.station_id = s.id and ss.site_role = 'current'
      where y.code = $1 and ss.geom is not null`,
    [system],
  );
  const seg = await client.query<{
    a: string;
    b: string;
    length_m: number | null;
    length_source: string;
  }>(
    `select sa.code as a, sb.code as b, g.length_m, g.length_source
       from rail.segments g
       join rail.systems y on y.id = g.system_id
       join rail.stations sa on sa.id = g.station_a_id
       join rail.stations sb on sb.id = g.station_b_id
      where y.code = $1 and g.path_code = 'default' and not g.is_superseded`,
    [system],
  );
  if (seg.rows.length === 0) throw new Error(`${system} 在資料庫中沒有路段`);
  return {
    stations: st.rows.map((r) => ({ code: r.code, nameZh: r.name_zh, lon: r.lon, lat: r.lat })),
    segments: seg.rows.map((r) => ({
      a: r.a,
      b: r.b,
      lengthM: r.length_m,
      lengthSource: r.length_source,
    })),
  };
}

const sameCoords = (x: LonLat[], y: LonLat[]) =>
  x.length === y.length &&
  x.every((p, i) => Math.abs(p[0] - y[i][0]) < 2e-7 && Math.abs(p[1] - y[i][1]) < 2e-7);

export type ApplyGeometryResult = {
  stats: { geomSet: number; lengthAdded: number; unchanged: number; officialKept: number };
  missingInSource: string[];
};

/** 寫入線型；呼叫端負責交易（dry-run 時 rollback） */
export async function applyGeometry(
  client: pg.ClientBase,
  c: SegmentCollection,
  sourceRef: string,
): Promise<ApplyGeometryResult> {
  const system = c.properties.system;
  const rows = await client.query<{
    id: string;
    a: string;
    b: string;
    length_m: number | null;
    length_source: string;
    geojson: string | null;
  }>(
    `select g.id, sa.code as a, sb.code as b, g.length_m, g.length_source,
            extensions.st_asgeojson(g.geom::extensions.geometry, 6) as geojson
       from rail.segments g
       join rail.systems y on y.id = g.system_id
       join rail.stations sa on sa.id = g.station_a_id
       join rail.stations sb on sb.id = g.station_b_id
      where y.code = $1 and g.path_code = 'default' and not g.is_superseded`,
    [system],
  );
  const byPair = new Map(rows.rows.map((r) => [pairKey(r.a, r.b), r]));
  const stats = { geomSet: 0, lengthAdded: 0, unchanged: 0, officialKept: 0 };
  const seen = new Set<string>();
  for (const f of c.features) {
    const key = pairKey(f.properties.a, f.properties.b);
    const row = byPair.get(key);
    if (!row) throw new Error(`線型檔的路段在資料庫中不存在：${system} ${key}`);
    seen.add(key);
    const coords = f.geometry.coordinates;
    const current = row.geojson ? (JSON.parse(row.geojson).coordinates as LonLat[]) : null;
    // 線型沿 a→b 存放（a、b 依代碼排序）；資料庫的 station_a／b 依 uuid 排序，方向不影響比對
    const geomSame =
      current !== null &&
      (sameCoords(current, coords) || sameCoords(current, [...coords].reverse()));
    const addLength = row.length_source !== "official";
    const lengthSame = !addLength || row.length_m === f.properties.lengthM;
    if (row.length_source === "official") stats.officialKept++;
    if (geomSame && lengthSame) {
      stats.unchanged++;
      continue;
    }
    const geojson = JSON.stringify({ type: "LineString", coordinates: coords });
    if (addLength) {
      await client.query(
        `update rail.segments
            set geom = extensions.st_geomfromgeojson($2)::extensions.geography,
                length_m = $3, length_source = 'geometry', updated_at = now()
          where id = $1`,
        [row.id, geojson, f.properties.lengthM],
      );
      if (row.length_m !== f.properties.lengthM) stats.lengthAdded++;
    } else {
      await client.query(
        `update rail.segments
            set geom = extensions.st_geomfromgeojson($2)::extensions.geography, updated_at = now()
          where id = $1`,
        [row.id, geojson],
      );
    }
    if (!geomSame) stats.geomSet++;
    await client.query(
      `insert into ops.data_revisions
         (entity_table, entity_id, change_type, before, after, reason, source_ref, review_status, reviewed_at)
       values ('rail.segments', $1, 'update', $2, $3, 'OSM 路段線型（D-60）', $4, 'approved', now())`,
      [
        row.id,
        JSON.stringify({
          length_m: row.length_m,
          length_source: row.length_source,
          has_geom: current !== null,
        }),
        JSON.stringify({
          length_m: addLength ? f.properties.lengthM : row.length_m,
          length_source: addLength ? "geometry" : row.length_source,
          geom_points: coords.length,
          geom_sha256: createHash("sha256").update(geojson).digest("hex"),
        }),
        sourceRef,
      ],
    );
  }
  const missingInSource = [...byPair.keys()].filter((k) => !seen.has(k)).sort();
  return { stats, missingInSource };
}

// ---------- 報告 ----------

const pct = (xs: number[], q: number) =>
  xs.length === 0 ? 0 : xs[Math.min(xs.length - 1, Math.floor(q * (xs.length - 1)))];

export function renderBuildReport(
  system: string,
  input: Omit<GeometryInput, "ways">,
  r: GeometryResult,
  meta: { osmBaseTimestamp: string | null; wayCount: number; cfg: GeometrySystemConfig },
  stamp: string,
): string {
  const name = new Map(input.stations.map((s) => [s.code, s.nameZh]));
  const label = (a: string, b: string) => `${name.get(a) ?? a}－${name.get(b) ?? b}（${a}｜${b}）`;
  const total = input.segments.length;
  const abs = r.comparisons.map((c) => Math.abs(c.diffPct)).sort((x, y) => x - y);
  const sumOfficial = r.comparisons.reduce((s, c) => s + c.officialM, 0);
  const sumGeometry = r.comparisons.reduce((s, c) => s + c.geometryM, 0);
  const bigDiff = [...r.comparisons]
    .filter((c) => Math.abs(c.diffPct) > 10)
    .sort((x, y) => Math.abs(y.diffPct) - Math.abs(x.diffPct));
  const fmtKm = (m: number) => (m / 1000).toFixed(2);
  const out = [
    `# ${system} 路段線型計算（${stamp}）`,
    "",
    `- OSM 資料時間：${meta.osmBaseTimestamp ?? "未知"}；軌道 way ${meta.wayCount} 條`,
    `- 門檻：吸附 ≤ ${meta.cfg.maxSnapM} 公尺；路徑 ≤ 直線 × ${meta.cfg.maxDetour} ＋ 500 公尺；精簡容差 ${meta.cfg.toleranceM} 公尺；複線吸附範圍 最近軌道 ＋ ${meta.cfg.parallelTrackM} 公尺`,
    `- **路段 ${total}：成功 ${r.features.length}、失敗 ${r.failures.length}**（覆蓋率 ${((r.features.length / total) * 100).toFixed(1)}%）`,
    `- 疑似折返：${r.reversals.length} 段`,
    `- 車站吸附距離（公尺）：中位數 ${pct(r.snapDistances, 0.5)}、90% ${pct(r.snapDistances, 0.9)}、最大 ${pct(r.snapDistances, 1)}；吸附失敗 ${r.snapFailures.length} 站`,
    "",
  ];
  if (r.comparisons.length > 0) {
    out.push(
      "## 與官方里程比對",
      "",
      `- 比對路段 ${r.comparisons.length}；誤差絕對值：中位數 **${pct(abs, 0.5).toFixed(2)}%**、90% ${pct(abs, 0.9).toFixed(2)}%、最大 ${pct(abs, 1).toFixed(2)}%`,
      `- 合計：官方 ${fmtKm(sumOfficial)} km、線型 ${fmtKm(sumGeometry)} km（差 ${(((sumGeometry - sumOfficial) / sumOfficial) * 100).toFixed(2)}%）`,
      `- 誤差 > 10% 的路段：${bigDiff.length}`,
      "",
    );
    if (bigDiff.length > 0) {
      out.push("| 路段 | 官方 km | 線型 km | 兩站直線 km | 誤差 |", "|---|---|---|---|---|");
      for (const c of bigDiff)
        out.push(
          `| ${label(c.a, c.b)} | ${fmtKm(c.officialM)} | ${fmtKm(c.geometryM)} | ${fmtKm(c.straightM)} | ${c.diffPct.toFixed(1)}% |`,
        );
      out.push("");
    }
  }
  if (r.reversals.length > 0) {
    out.push("## 疑似折返（線型已產生，請人工確認）", "");
    for (const v of r.reversals) out.push(`- ${label(v.a, v.b)}：折返點 ${v.at[1]}, ${v.at[0]}`);
    out.push("");
  }
  if (r.failures.length > 0) {
    out.push("## 失敗路段（不寫線型，地圖維持直線）", "");
    for (const f of r.failures) out.push(`- ${label(f.a, f.b)}：${f.reason}`);
    out.push("");
  }
  if (r.snapFailures.length > 0) {
    out.push("## 吸附失敗的車站", "");
    for (const s of r.snapFailures)
      out.push(`- ${name.get(s.code) ?? s.code}（${s.code}）：最近軌道 ${s.distanceM ?? "—"} 公尺`);
    out.push("");
  }
  return out.join("\n");
}
