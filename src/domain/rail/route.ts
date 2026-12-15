// 乘車路徑（BR-11、D-14、UI_SPEC §3）：在同一系統的路段圖上，依上車站、經由站、下車站找出合理路徑。
// 兩站之間有多條長度相近的路徑（例如臺鐵山線／海線）時列出供使用者選擇，不自動決定。
// 純函式；網站的乘車表單與伺服器端送出前的檢查共用同一份邏輯。

export type RouteEdge = { a: string; b: string; lengthM: number | null };

export type RouteOption = {
  /** 依搭乘順序的車站代碼（含上下車站） */
  stations: string[];
  /** 估計長度（公尺）；路段沒有長度時以系統平均補上，只用於排序與比較 */
  lengthM: number;
  /** 是否有路段沒有長度 */
  hasMissingLength: boolean;
};

export type RouteResult =
  | { ok: true; options: RouteOption[] }
  | {
      ok: false;
      reason: "too-few-stations" | "same-station-needs-via" | "unknown-station" | "disconnected";
      station?: string;
    };

export type RouteOptionsConfig = {
  /** 每一段（相鄰兩個指定站之間）最多考慮幾條路徑 */
  perLeg?: number;
  /** 與最短路徑相比，長度在幾倍以內才列為選項 */
  tolerance?: number;
  /** 最多回傳幾個組合 */
  maxOptions?: number;
};

type Graph = Map<string, Map<string, number>>;

function buildGraph(edges: readonly RouteEdge[]): { graph: Graph; missing: Set<string> } {
  const known = edges.map((e) => e.lengthM).filter((v): v is number => v !== null && v > 0);
  const fallback = known.length ? known.reduce((s, v) => s + v, 0) / known.length : 1000;
  const graph: Graph = new Map();
  const missing = new Set<string>();
  const add = (x: string, y: string, w: number) => {
    const m = graph.get(x) ?? new Map<string, number>();
    // 同一對車站若有多筆路段，取最短者（目前資料每對只有一筆）
    m.set(y, Math.min(m.get(y) ?? Infinity, w));
    graph.set(x, m);
  };
  for (const e of edges) {
    const w = e.lengthM !== null && e.lengthM > 0 ? e.lengthM : fallback;
    if (e.lengthM === null) missing.add(edgeKey(e.a, e.b));
    add(e.a, e.b, w);
    add(e.b, e.a, w);
  }
  return { graph, missing };
}

function edgeKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/** Dijkstra；blockedNodes／blockedEdges 供 Yen 演算法使用。車站數百個以內，線性掃描即可。 */
function shortestPath(
  graph: Graph,
  from: string,
  to: string,
  blockedNodes: ReadonlySet<string> = new Set(),
  blockedEdges: ReadonlySet<string> = new Set(),
): { path: string[]; cost: number } | null {
  const dist = new Map<string, number>([[from, 0]]);
  const prev = new Map<string, string>();
  const done = new Set<string>();
  for (;;) {
    let cur: string | null = null;
    let best = Infinity;
    for (const [node, d] of dist) {
      if (!done.has(node) && d < best) {
        best = d;
        cur = node;
      }
    }
    if (cur === null) return null;
    if (cur === to) break;
    done.add(cur);
    for (const [next, w] of graph.get(cur) ?? []) {
      if (done.has(next) || blockedNodes.has(next) || blockedEdges.has(`${cur}>${next}`)) continue;
      const nd = best + w;
      if (nd < (dist.get(next) ?? Infinity)) {
        dist.set(next, nd);
        prev.set(next, cur);
      }
    }
  }
  const path = [to];
  while (path[0] !== from) path.unshift(prev.get(path[0]!)!);
  return { path, cost: dist.get(to)! };
}

function pathCost(graph: Graph, path: readonly string[]): number {
  let cost = 0;
  for (let i = 0; i < path.length - 1; i++) cost += graph.get(path[i]!)!.get(path[i + 1]!)!;
  return cost;
}

/** Yen 演算法：由短到長的前 k 條簡單路徑。 */
function kShortestPaths(graph: Graph, from: string, to: string, k: number) {
  const first = shortestPath(graph, from, to);
  if (!first) return [];
  const found = [first];
  const candidates: { path: string[]; cost: number }[] = [];
  const seen = new Set([first.path.join(">")]);
  while (found.length < k) {
    const last = found[found.length - 1]!.path;
    for (let i = 0; i < last.length - 1; i++) {
      const spur = last[i]!;
      const root = last.slice(0, i + 1);
      const blockedEdges = new Set<string>();
      for (const p of found) {
        if (p.path.length > i && root.every((s, j) => p.path[j] === s)) {
          blockedEdges.add(`${p.path[i]}>${p.path[i + 1]}`);
        }
      }
      const blockedNodes = new Set(root.slice(0, -1));
      const tail = shortestPath(graph, spur, to, blockedNodes, blockedEdges);
      if (!tail) continue;
      const path = [...root.slice(0, -1), ...tail.path];
      const key = path.join(">");
      if (seen.has(key)) continue;
      seen.add(key);
      candidates.push({ path, cost: pathCost(graph, path) });
    }
    if (!candidates.length) break;
    candidates.sort((x, y) => x.cost - y.cost);
    found.push(candidates.shift()!);
  }
  return found;
}

/**
 * @param edges 該系統的路段
 * @param waypoints 上車站、依序的經由站、下車站（車站代碼）
 */
export function findRouteOptions(
  edges: readonly RouteEdge[],
  waypoints: readonly string[],
  { perLeg = 3, tolerance = 1.25, maxOptions = 4 }: RouteOptionsConfig = {},
): RouteResult {
  if (waypoints.length < 2) return { ok: false, reason: "too-few-stations" };
  // D-14：上下車同站時必須指定至少一個經由站，否則無法得知繞行的路徑。
  if (waypoints.length === 2 && waypoints[0] === waypoints[1]) {
    return { ok: false, reason: "same-station-needs-via" };
  }
  const { graph, missing } = buildGraph(edges);
  for (const w of waypoints) {
    if (!graph.has(w)) return { ok: false, reason: "unknown-station", station: w };
  }

  let combos: { path: string[]; cost: number }[] = [{ path: [waypoints[0]!], cost: 0 }];
  for (let i = 0; i < waypoints.length - 1; i++) {
    const from = waypoints[i]!;
    const to = waypoints[i + 1]!;
    if (from === to) continue; // 連續兩個相同的指定站視為同一站
    const legs = kShortestPaths(graph, from, to, perLeg);
    if (!legs.length) return { ok: false, reason: "disconnected", station: to };
    const limit = legs[0]!.cost * tolerance;
    const usable = legs.filter((l) => l.cost <= limit);
    const next: typeof combos = [];
    for (const c of combos) {
      for (const l of usable)
        next.push({ path: [...c.path, ...l.path.slice(1)], cost: c.cost + l.cost });
    }
    combos = next.sort((x, y) => x.cost - y.cost).slice(0, maxOptions);
  }
  if (combos.length === 1 && combos[0]!.path.length === 1) {
    return { ok: false, reason: "same-station-needs-via" };
  }

  return {
    ok: true,
    options: combos.map((c) => ({
      stations: c.path,
      lengthM: Math.round(c.cost),
      hasMissingLength: c.path.some((s, i) => i > 0 && missing.has(edgeKey(c.path[i - 1]!, s))),
    })),
  };
}

/**
 * 用來區分選項的標記：優先用此選項經過、其他選項都沒經過的第一個車站（例如「經 苗栗」對「經 苑裡」）；
 * 沒有獨有車站時（例如只差在成功—追分這段連絡線）改用第一個獨有路段。都沒有時回傳 null。
 */
export type RouteMarker =
  { kind: "station"; code: string } | { kind: "edge"; a: string; b: string };

export function distinguishingMarker(
  option: RouteOption,
  others: readonly RouteOption[],
): RouteMarker | null {
  const rest = others.filter((o) => o !== option);
  const stationSets = rest.map((o) => new Set(o.stations));
  const station = option.stations.find((s) => stationSets.every((set) => !set.has(s)));
  if (station) return { kind: "station", code: station };
  const edgeSets = rest.map(
    (o) => new Set(o.stations.slice(1).map((s, i) => edgeKey(o.stations[i]!, s))),
  );
  for (let i = 1; i < option.stations.length; i++) {
    const a = option.stations[i - 1]!;
    const b = option.stations[i]!;
    if (edgeSets.every((set) => !set.has(edgeKey(a, b)))) return { kind: "edge", a, b };
  }
  return null;
}

/** 只回傳獨有車站（相容舊呼叫）；沒有時為 null。 */
export function distinguishingStation(
  option: RouteOption,
  others: readonly RouteOption[],
): string | null {
  const m = distinguishingMarker(option, others);
  return m?.kind === "station" ? m.code : null;
}

/** 選項是否仍為目前條件下的合法選擇（伺服器端送出前再檢查一次，BR-11）。 */
export function isSameRoute(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((s, i) => s === b[i]);
}
