// 路段線型計算（D-60）：以虛構的小路網測試吸附、選路、精簡與品質檢查。
// 座標、站碼、軌道皆為虛構，不代表任何真實鐵道。
import { describe, expect, it } from "vitest";
import {
  buildGraph,
  haversine,
  type LonLat,
  type OsmWay,
  pathLength,
  SERVICE_TRACK_COST,
  shortestPath,
  simplify,
} from "../../../scripts/import/geometry/graph.mts";
import {
  computeSegmentGeometries,
  findReversal,
  serializeCollection,
  trimWays,
  type SegmentCollection,
} from "../../../scripts/import/geometry/segments.mts";

// 以 (121.0, 24.0) 為原點、以公尺指定位置；每度長度與 haversine 使用相同的地球半徑
const LON0 = 121;
const LAT0 = 24;
const M_PER_DEG = (6_371_008.8 * Math.PI) / 180;
const at = (eastM: number, northM: number): LonLat => [
  LON0 + eastM / (M_PER_DEG * Math.cos((LAT0 * Math.PI) / 180)),
  LAT0 + northM / M_PER_DEG,
];
let nextNode = 1;
const way = (id: number, points: LonLat[], nodes?: number[], service?: string): OsmWay => ({
  id,
  nodes: nodes ?? points.map(() => nextNode++),
  geometry: points,
  ...(service ? { service } : {}),
});
const station = (code: string, p: LonLat) => ({ code, lon: p[0], lat: p[1] });

describe("haversine", () => {
  it("緯度 0.001° 約 111 公尺", () => {
    expect(haversine([121, 24], [121, 24.001])).toBeCloseTo(111.2, 0);
  });
});

describe("buildGraph 吸附", () => {
  const track = way(1, [at(0, 0), at(0, 1000), at(0, 2000)], [101, 102, 103]);

  it("車站投影到軌道上，吸附距離為垂直距離", () => {
    const { snaps, graph } = buildGraph([track], [station("A", at(30, 500))], 300);
    const s = snaps.get("A")!;
    expect(s.node).toBe("station:A");
    expect(s.distanceM).toBe(30);
    expect(s.tracks).toBe(1);
    const p = graph.coord.get("station:A")!;
    expect(haversine(p, at(0, 500))).toBeLessThan(1);
  });

  it("超過吸附距離即失敗，並記錄最近距離", () => {
    const { snaps } = buildGraph([track], [station("A", at(400, 500))], 300);
    expect(snaps.get("A")).toEqual({ node: null, distanceM: 400, tracks: 0 });
  });

  it("複線（兩條不相連的 way）兩站各自吸附兩條軌道，仍可找到路徑", () => {
    const up = way(10, [at(0, 0), at(0, 3000)]);
    const down = way(11, [at(8, 0), at(8, 3000)]);
    // A 較靠近上行線、B 較靠近下行線：若只吸附最近軌道，兩站不相連
    const { graph, snaps } = buildGraph(
      [up, down],
      [station("A", at(-5, 500)), station("B", at(13, 2500))],
      300,
    );
    expect(snaps.get("A")!.tracks).toBe(2);
    const p = shortestPath(graph, "station:A", "station:B", 5000);
    expect(p).not.toBeNull();
    expect(p!.lengthM).toBeGreaterThan(1995);
    expect(p!.lengthM).toBeLessThan(2030);
  });

  it("站房離正線較遠、近處都是待避線時，仍連接最近的正線", () => {
    const main = way(20, [at(150, -2000), at(150, 2000)]);
    // 12 條以上的站場待避線，只在南端接回正線
    const sidings = Array.from({ length: 14 }, (_, i) =>
      way(100 + i, [at(20 + i * 5, 0), at(150, -300)], [500 + i, 999], "siding"),
    );
    const mainJoin = way(21, [at(150, -300), at(150, -299)], [999, 998]);
    const { graph, snaps } = buildGraph(
      [main, mainJoin, ...sidings],
      [station("A", at(0, 0)), station("B", at(150, 1500))],
      300,
    );
    expect(snaps.get("A")!.distanceM).toBe(20);
    // 車站節點放在正線上，相鄰路段在同一點相接，不會畫出橫跨站場的連接線
    expect(haversine(graph.coord.get("station:A")!, at(150, 0))).toBeLessThan(1);
    const p = shortestPath(graph, "station:A", "station:B", 5000)!;
    // 直接接上正線往北（約 150＋1500），而不是經待避線南下再折返
    expect(p.lengthM).toBeLessThan(1700);
  });

  it("螺旋線同一條線從車站旁 80 公尺經過：預設會抄捷徑，調小複線吸附範圍後沿螺旋走", () => {
    // A 往北經過 B 東側 80 公尺，繞一圈後才抵達 B（類似山區螺旋線；OSM 會分成多條 way）
    const up = way(30, [at(0, 0), at(80, 1000), at(80, 2000)], [301, 302, 303]);
    const around = way(
      31,
      [at(80, 2000), at(-500, 2000), at(-500, 1000), at(0, 1000)],
      [303, 304, 305, 306],
    );
    const stations = [station("A", at(0, 0)), station("B", at(0, 1000))];
    const alongLoop = 1003 + 1000 + 580 + 1000 + 500;

    const loose = buildGraph([up, around], stations, 300);
    const shortcut = shortestPath(loose.graph, "station:A", "station:B", 10_000)!;
    expect(shortcut.lengthM).toBeLessThan(1200);

    const tight = buildGraph([up, around], stations, 300, 50);
    expect(tight.snaps.get("B")!.tracks).toBe(1);
    const spiral = shortestPath(tight.graph, "station:A", "station:B", 10_000)!;
    expect(spiral.lengthM).toBeGreaterThan(alongLoop - 20);
    expect(spiral.lengthM).toBeLessThan(alongLoop + 20);
  });
});

describe("shortestPath", () => {
  // Y 形分岔：J 往東北到 B、往西北到 C
  const trunk = way(1, [at(0, 0), at(0, 1000)], [1, 2]);
  const east = way(2, [at(0, 1000), at(700, 1700)], [2, 3]);
  const west = way(3, [at(0, 1000), at(-700, 1700)], [2, 4]);
  const stations = [
    station("A", at(0, 0)),
    station("B", at(700, 1700)),
    station("C", at(-700, 1700)),
  ];

  it("分岔時走往目的站的那一支", () => {
    const { graph } = buildGraph([trunk, east, west], stations, 300);
    const p = shortestPath(graph, "station:A", "station:B", 10_000)!;
    expect(p.lengthM).toBeCloseTo(1000 + Math.hypot(700, 700), -1);
    expect(p.coords.every(([lon]) => lon >= LON0 - 1e-9)).toBe(true);
  });

  it("超過長度上限回傳 null", () => {
    const { graph } = buildGraph([trunk, east, west], stations, 300);
    expect(shortestPath(graph, "station:A", "station:B", 1500)).toBeNull();
  });

  it("站場軌道加權：捷徑若是待避線，較長但不到倍數的正線優先", () => {
    // 正線繞一個彎 1400 公尺；待避線直通 1000 公尺（成本 ×3 = 3000）
    const main = way(5, [at(0, 0), at(200, 700), at(0, 1400)], [11, 12, 13]);
    const chord = way(6, [at(0, 0), at(0, 1400)], [11, 13], "siding");
    const { graph } = buildGraph(
      [main, chord],
      [station("A", at(0, 0)), station("B", at(0, 1400))],
      50,
    );
    const p = shortestPath(graph, "station:A", "station:B", 5000)!;
    expect(p.lengthM).toBeCloseTo(2 * Math.hypot(200, 700), -1);
    expect(SERVICE_TRACK_COST).toBeGreaterThan(1);
  });

  it("環狀線：兩站之間走較短的一側", () => {
    const ring = way(
      7,
      [at(0, 0), at(1000, 0), at(1000, 1000), at(0, 1000), at(0, 0)],
      [21, 22, 23, 24, 21],
    );
    const { graph } = buildGraph([ring], [station("A", at(0, 200)), station("B", at(200, 0))], 50);
    const p = shortestPath(graph, "station:A", "station:B", 5000)!;
    expect(p.lengthM).toBeCloseTo(400, -1);
  });
});

describe("simplify", () => {
  it("共線點被移除，頭尾保留，長度幾乎不變", () => {
    const line = Array.from({ length: 21 }, (_, i) => at(i % 2 === 0 ? 0 : 1, i * 100));
    const out = simplify(line, 5);
    expect(out[0]).toEqual(line[0]);
    expect(out.at(-1)).toEqual(line.at(-1));
    expect(out.length).toBe(2);
    expect(Math.abs(pathLength(out) - 2000)).toBeLessThan(1);
  });

  it("超過容差的轉折保留", () => {
    const out = simplify([at(0, 0), at(100, 1000), at(0, 2000)], 5);
    expect(out).toHaveLength(3);
  });
});

describe("findReversal", () => {
  it("偵測接近 180° 的折返", () => {
    expect(findReversal([at(0, 0), at(0, 300), at(5, 0)])).not.toBeNull();
  });
  it("一般彎道與短距離的換股道不算折返", () => {
    expect(findReversal([at(0, 0), at(0, 300), at(300, 300)])).toBeNull();
    expect(findReversal([at(0, 0), at(0, 300), at(8, 290), at(8, 1000)])).toBeNull();
  });
});

describe("computeSegmentGeometries", () => {
  const line = way(1, [at(0, 0), at(0, 1000), at(0, 2000), at(0, 3000)]);
  const stations = [
    { code: "x-a", nameZh: "甲", ...pt(at(10, 0)) },
    { code: "x-b", nameZh: "乙", ...pt(at(-10, 1000)) },
    { code: "x-c", nameZh: "丙", ...pt(at(0, 3000)) },
    { code: "x-far", nameZh: "遠", ...pt(at(900, 2000)) },
  ];
  function pt(p: LonLat) {
    return { lon: p[0], lat: p[1] };
  }
  const cfg = { maxSnapM: 300, maxDetour: 2.5, toleranceM: 5 };

  it("成功路段產生線型與長度；官方里程路段列入比對", () => {
    const r = computeSegmentGeometries(
      {
        stations,
        ways: [line],
        segments: [
          { a: "x-b", b: "x-a", lengthM: 1100, lengthSource: "official" },
          { a: "x-b", b: "x-c", lengthM: null, lengthSource: "none" },
        ],
      },
      cfg,
    );
    expect(r.failures).toEqual([]);
    expect(r.features.map((f) => [f.properties.a, f.properties.b])).toEqual([
      ["x-a", "x-b"],
      ["x-b", "x-c"],
    ]);
    expect(r.features[0].properties.lengthM).toBe(1000);
    expect(r.comparisons).toHaveLength(1);
    expect(r.comparisons[0].diffPct).toBeCloseTo(-9.09, 1);
    expect(r.features.every((f) => f.geometry.coordinates.length >= 2)).toBe(true);
  });

  it("吸附失敗、繞道過長的路段列為失敗，不產生線型", () => {
    // 乙、丙之間只有一條往東 5 公里再折回的軌道：路徑遠超過直線 × 2.5
    const detour = way(50, [at(0, 0), at(5000, 500), at(0, 1000)]);
    const r = computeSegmentGeometries(
      {
        stations: [
          { code: "y-a", nameZh: "甲", ...pt(at(0, 0)) },
          { code: "y-b", nameZh: "乙", ...pt(at(0, 1000)) },
          { code: "y-far", nameZh: "遠", ...pt(at(-900, 0)) },
        ],
        ways: [detour],
        segments: [
          { a: "y-a", b: "y-b", lengthM: null, lengthSource: "none" },
          { a: "y-a", b: "y-far", lengthM: null, lengthSource: "none" },
        ],
      },
      cfg,
    );
    expect(r.features).toEqual([]);
    expect(r.failures.map((f) => f.reason)).toEqual([
      expect.stringContaining("找不到"),
      expect.stringContaining("離軌道超過 300 公尺：y-far"),
    ]);
    expect(r.snapFailures.map((s) => s.code)).toEqual(["y-far"]);
  });
});

describe("trimWays／serializeCollection", () => {
  it("只保留完整的 way，保留 service 標籤，依 id 排序", () => {
    const ways = trimWays({
      elements: [
        { type: "node", id: 1 },
        {
          type: "way",
          id: 9,
          nodes: [1, 2],
          geometry: [
            { lon: 121.1234567, lat: 24.1 },
            { lon: 121.2, lat: 24.2 },
          ],
          tags: { service: "siding" },
        },
        { type: "way", id: 3, nodes: [1, 2], geometry: [{ lon: 1, lat: 2 }, null] },
        {
          type: "way",
          id: 5,
          nodes: [3, 4],
          geometry: [
            { lon: 121, lat: 24 },
            { lon: 121, lat: 24.1 },
          ],
        },
      ],
    });
    expect(ways.map((w) => w.id)).toEqual([5, 9]);
    expect(ways[1].service).toBe("siding");
    expect(ways[1].geometry[0]).toEqual([121.123457, 24.1]);
    expect(ways[0].service).toBeUndefined();
  });

  it("序列化後可還原，且每個路段一行", () => {
    const c: SegmentCollection = {
      type: "FeatureCollection",
      properties: {
        system: "x",
        osmBaseTimestamp: null,
        fetchedAt: "2026-01-01T00:00:00Z",
        query: "q",
        maxSnapM: 300,
        maxDetour: 2.5,
        toleranceM: 5,
        parallelTrackM: 100,
        license: "ODbL",
        attribution: "© OpenStreetMap contributors",
      },
      features: [
        {
          type: "Feature",
          properties: { a: "x-a", b: "x-b", lengthM: 10, snapA: 1, snapB: 2 },
          geometry: { type: "LineString", coordinates: [at(0, 0), at(0, 10)] },
        },
        {
          type: "Feature",
          properties: { a: "x-b", b: "x-c", lengthM: 20, snapA: 1, snapB: 2 },
          geometry: { type: "LineString", coordinates: [at(0, 10), at(0, 30)] },
        },
      ],
    };
    const text = serializeCollection(c);
    expect(JSON.parse(text)).toEqual(c);
    expect(text.split("\n").filter((l) => l.includes('"Feature"'))).toHaveLength(2);
  });
});
