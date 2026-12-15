// 軌道路網圖與路段線型計算（D-60）。純函式，不連資料庫、不連網路。
//
// 做法：OSM 軌道 way 的相鄰節點連成邊；車站投影到附近的軌道上；路段線型＝兩站之間成本最低的路徑。
// 成本＝大地線距離，待避線、渡線等站場軌道（OSM service=*）乘上 SERVICE_TRACK_COST，讓路徑優先走正線；
// 長度一律以實際公尺數計算（不含加權），且以未精簡的路徑計算，精簡只影響畫面用的線型。

export type LonLat = [number, number];

export type OsmWay = {
  id: number;
  /** OSM 節點 id，與 geometry 一一對應 */
  nodes: number[];
  geometry: LonLat[];
  /** OSM service 標籤（siding、crossover 等）；正線沒有此值 */
  service?: string;
};

/** 站場軌道的成本倍數：只影響選路，不影響長度 */
export const SERVICE_TRACK_COST = 3;

const EARTH_RADIUS_M = 6_371_008.8;
const toRad = (d: number) => (d * Math.PI) / 180;

/** 兩點間大地線距離（公尺，haversine） */
export function haversine(a: LonLat, b: LonLat): number {
  const dLat = toRad(b[1] - a[1]);
  const dLon = toRad(b[0] - a[0]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function pathLength(coords: LonLat[]): number {
  let sum = 0;
  for (let i = 1; i < coords.length; i++) sum += haversine(coords[i - 1], coords[i]);
  return sum;
}

/** 以 origin 為中心的等距投影（公尺），只用於小範圍的最近點與精簡計算 */
function projector(origin: LonLat) {
  const kx = (Math.PI / 180) * EARTH_RADIUS_M * Math.cos(toRad(origin[1]));
  const ky = (Math.PI / 180) * EARTH_RADIUS_M;
  return {
    to: (p: LonLat): [number, number] => [(p[0] - origin[0]) * kx, (p[1] - origin[1]) * ky],
    from: (x: number, y: number): LonLat => [origin[0] + x / kx, origin[1] + y / ky],
  };
}

type Edge = { a: string; b: string; way: number; factor: number };

/** 車站在其他軌道上的吸附點，距離不超過最近軌道＋此值即一併連接（複線、站內多股道） */
export const PARALLEL_TRACK_M = 100;
/** 每座車站最多連接的軌道數 */
const MAX_TRACKS_PER_STATION = 12;

export type RailGraph = {
  coord: Map<string, LonLat>;
  /** w：選路成本；m：實際長度（公尺） */
  adj: Map<string, { to: string; w: number; m: number }[]>;
};

export type SnapResult = {
  /** 圖上的車站節點 id（`station:<code>`）；吸附失敗時為 null */
  node: string | null;
  /** 車站到最近軌道的距離（公尺） */
  distanceM: number | null;
  /** 連接的軌道數（複線時通常為 2 以上） */
  tracks: number;
};

function addEdge(g: RailGraph, a: string, b: string, factor = 1) {
  if (a === b) return;
  const m = haversine(g.coord.get(a)!, g.coord.get(b)!);
  for (const [x, y] of [
    [a, b],
    [b, a],
  ] as const) {
    const list = g.adj.get(x) ?? [];
    if (!list.some((e) => e.to === y)) list.push({ to: y, w: m * factor, m });
    g.adj.set(x, list);
  }
}

/**
 * 建立路網圖並把車站投影到軌道上。
 * OSM 的複線是各自獨立的 way，站間沒有渡線就不相連；因此車站會吸附到附近每一條軌道
 * （距離不超過最近軌道 ＋ parallelTrackM，預設 PARALLEL_TRACK_M），各吸附點以直線距離連到車站節點，
 * 等於允許列車在車站換股道。同一條邊上有多個吸附點時，依投影位置排序後串接。
 */
export function buildGraph(
  ways: OsmWay[],
  stations: { code: string; lon: number; lat: number }[],
  maxSnapM: number,
  parallelTrackM = PARALLEL_TRACK_M,
): { graph: RailGraph; snaps: Map<string, SnapResult> } {
  const coord = new Map<string, LonLat>();
  const edges: Edge[] = [];
  ways.forEach((w, wi) => {
    w.nodes.forEach((n, i) => coord.set(`n${n}`, w.geometry[i]));
    const factor = w.service ? SERVICE_TRACK_COST : 1;
    for (let i = 1; i < w.nodes.length; i++)
      edges.push({ a: `n${w.nodes[i - 1]}`, b: `n${w.nodes[i]}`, way: wi, factor });
  });

  // 每座車站找最近的邊（暴力搜尋；全台臺鐵約 2 萬條邊 × 數百站，數秒內完成）
  const snaps = new Map<string, SnapResult>();
  const onEdge = new Map<number, { id: string; t: number }[]>();
  const hubLinks: [string, string][] = [];
  for (const s of stations) {
    const p: LonLat = [s.lon, s.lat];
    const proj = projector(p);
    // 每條 way 只留最近的投影點
    const perWay = new Map<number, { edge: number; t: number; d: number; point: LonLat }>();
    for (let i = 0; i < edges.length; i++) {
      const A = coord.get(edges[i].a)!;
      const B = coord.get(edges[i].b)!;
      // 粗篩：邊的兩端都離車站超過 maxSnap＋邊長，就不可能更近
      if (Math.abs(A[1] - s.lat) > 0.05 && Math.abs(B[1] - s.lat) > 0.05) continue;
      const [ax, ay] = proj.to(A);
      const [bx, by] = proj.to(B);
      const dx = bx - ax;
      const dy = by - ay;
      const len2 = dx * dx + dy * dy;
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
      const x = ax + t * dx;
      const y = ay + t * dy;
      const d = Math.hypot(x, y);
      const cur = perWay.get(edges[i].way);
      if (!cur || d < cur.d) perWay.set(edges[i].way, { edge: i, t, d, point: proj.from(x, y) });
    }
    const ranked = [...perWay.values()].sort((x, y) => x.d - y.d);
    const best = ranked[0];
    if (!best || best.d > maxSnapM) {
      snaps.set(s.code, { node: null, distanceM: best ? Math.round(best.d) : null, tracks: 0 });
      continue;
    }
    // 正線優先：大型站場的待避線很多，只取最近的幾條可能連不到正線；
    // 車站座標常在站房，離正線較遠，因此吸附範圍內最近的正線一律連接
    const near = ranked.filter((r) => r.d <= Math.min(maxSnapM, best.d + parallelTrackM));
    const mainLine = ranked.find((r) => !ways[edges[r.edge].way].service && r.d <= maxSnapM);
    if (mainLine && !near.includes(mainLine)) near.push(mainLine);
    const picked = [
      ...near.filter((r) => !ways[edges[r.edge].way].service),
      ...near.filter((r) => ways[edges[r.edge].way].service),
    ]
      .slice(0, MAX_TRACKS_PER_STATION)
      .sort((x, y) => x.d - y.d);
    // 車站節點放在最近的正線上（沒有正線才用最近的軌道）：相鄰路段在同一點相接，
    // 站房離正線較遠時也不會畫出橫跨站場的連接線
    const hub = `station:${s.code}`;
    coord.set(hub, (mainLine ?? best).point);
    picked.forEach((r, k) => {
      const id = `${hub}#${k}`;
      coord.set(id, r.point);
      const list = onEdge.get(r.edge) ?? [];
      list.push({ id, t: r.t });
      onEdge.set(r.edge, list);
      hubLinks.push([hub, id]);
    });
    snaps.set(s.code, { node: hub, distanceM: Math.round(best.d), tracks: picked.length });
  }

  const graph: RailGraph = { coord, adj: new Map() };
  edges.forEach((e, i) => {
    const points = (onEdge.get(i) ?? []).sort((x, y) => x.t - y.t);
    const chain = [e.a, ...points.map((p) => p.id), e.b];
    for (let k = 1; k < chain.length; k++) addEdge(graph, chain[k - 1], chain[k], e.factor);
  });
  for (const [hub, id] of hubLinks) addEdge(graph, hub, id);
  return { graph, snaps };
}

/** 二元堆積（Dijkstra 用） */
class MinHeap {
  private items: { key: string; d: number }[] = [];
  get size() {
    return this.items.length;
  }
  push(key: string, d: number) {
    const a = this.items;
    a.push({ key, d });
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].d <= a[i].d) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop() {
    const a = this.items;
    const top = a[0];
    const last = a.pop()!;
    if (a.length > 0) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && a[l].d < a[m].d) m = l;
        if (r < a.length && a[r].d < a[m].d) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

/**
 * 成本最低的路徑（Dijkstra，成本見 SERVICE_TRACK_COST）。實際長度超過 maxM 的延伸直接剪掉；
 * 這是近似的限長搜尋：被剪掉的節點可能另有較長成本但較短長度的走法，但門檻本身已有寬裕，實務上不影響。
 * 找不到 maxM 內的路徑時回傳 null。
 */
export function shortestPath(
  g: RailGraph,
  from: string,
  to: string,
  maxM: number,
): { coords: LonLat[]; lengthM: number } | null {
  const cost = new Map<string, number>([[from, 0]]);
  const len = new Map<string, number>([[from, 0]]);
  const prev = new Map<string, string>();
  const heap = new MinHeap();
  const maxCost = maxM * SERVICE_TRACK_COST;
  heap.push(from, 0);
  while (heap.size > 0) {
    const { key, d } = heap.pop();
    if (d > (cost.get(key) ?? Infinity)) continue;
    if (key === to) break;
    if (d > maxCost) return null;
    const l = len.get(key)!;
    for (const e of g.adj.get(key) ?? []) {
      const nd = d + e.w;
      const nl = l + e.m;
      if (nl > maxM) continue;
      if (nd < (cost.get(e.to) ?? Infinity)) {
        cost.set(e.to, nd);
        len.set(e.to, nl);
        prev.set(e.to, key);
        heap.push(e.to, nd);
      }
    }
  }
  if (!cost.has(to)) return null;
  const nodes = [to];
  while (nodes[nodes.length - 1] !== from) nodes.push(prev.get(nodes[nodes.length - 1])!);
  nodes.reverse();
  const lengthM = len.get(to)!;
  return { coords: nodes.map((n) => g.coord.get(n)!), lengthM };
}

/** Douglas–Peucker 精簡（容差單位：公尺）；保留頭尾 */
export function simplify(coords: LonLat[], toleranceM: number): LonLat[] {
  if (coords.length <= 2) return coords;
  const proj = projector(coords[0]);
  const pts = coords.map((c) => proj.to(c));
  const keep = new Uint8Array(coords.length);
  keep[0] = 1;
  keep[coords.length - 1] = 1;
  const stack: [number, number][] = [[0, coords.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop()!;
    const [sx, sy] = pts[s];
    const [ex, ey] = pts[e];
    const dx = ex - sx;
    const dy = ey - sy;
    const len = Math.hypot(dx, dy);
    let maxD = -1;
    let idx = -1;
    for (let i = s + 1; i < e; i++) {
      const [px, py] = pts[i];
      const d =
        len === 0
          ? Math.hypot(px - sx, py - sy)
          : Math.abs(dy * px - dx * py + ex * sy - ey * sx) / len;
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (maxD > toleranceM) {
      keep[idx] = 1;
      stack.push([s, idx], [idx, e]);
    }
  }
  return coords.filter((_, i) => keep[i]);
}

export const round6 = (c: LonLat): LonLat => [
  Math.round(c[0] * 1e6) / 1e6,
  Math.round(c[1] * 1e6) / 1e6,
];
