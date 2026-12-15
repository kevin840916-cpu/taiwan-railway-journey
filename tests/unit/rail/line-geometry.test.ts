// 路線線型組裝（D-60）與路段線型靜態檔。站碼與座標為虛構，不代表任何真實鐵道。
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import manifest from "@/data/rail/generated/manifest.json";
import { getRailNetwork } from "@/data/rail/network";
import { parseRailGeometry } from "@/data/rail/geometry-fetch";
import { railGeometrySchema } from "@/data/schemas/rail-geometry";
import { assembleLine, indexSegmentShapes, type Position } from "@/domain/rail/line-geometry";
import { buildMapData } from "@/features/map/map-data";

const P: Record<string, Position> = {
  A: [121, 24],
  B: [121, 24.01],
  C: [121, 24.02],
  D: [121, 24.03],
};
const pos = (c: string) => P[c];

describe("assembleLine", () => {
  // A–B 以 (121.001, 24.005) 彎過去；B–C 存成 C→B 方向
  const index = indexSegmentShapes([
    { a: "A", b: "B", coordinates: [P.A, [121.001, 24.005], P.B] },
    { a: "C", b: "B", coordinates: [P.C, [120.999, 24.015], P.B] },
  ]);

  it("相鄰路段在車站接成一條線，反方向路段自動反轉", () => {
    const r = assembleLine(["A", "B", "C"], pos, index);
    expect(r.approximate).toEqual([]);
    expect(r.traced).toEqual([[P.A, [121.001, 24.005], P.B, [120.999, 24.015], P.C]]);
  });

  it("沒有線型的路段以兩站直線另外回傳，前後的線型各自成段", () => {
    const r = assembleLine(["A", "B", "C", "D"], pos, index);
    expect(r.traced).toHaveLength(1);
    expect(r.approximate).toEqual([[P.C, P.D]]);
    const r2 = assembleLine(["D", "C", "B", "A"], pos, index);
    expect(r2.approximate).toEqual([[P.D, P.C]]);
    expect(r2.traced).toEqual([[P.C, [120.999, 24.015], P.B, [121.001, 24.005], P.A]]);
  });

  it("中間缺一段時，前後線型分成兩段", () => {
    const idx = indexSegmentShapes([
      { a: "A", b: "B", coordinates: [P.A, P.B] },
      { a: "C", b: "D", coordinates: [P.C, P.D] },
    ]);
    const r = assembleLine(["A", "B", "C", "D"], pos, idx);
    expect(r.traced).toEqual([
      [P.A, P.B],
      [P.C, P.D],
    ]);
    expect(r.approximate).toEqual([[P.B, P.C]]);
  });

  it("環狀線（尾端補回第一站）也會接回起點", () => {
    const idx = indexSegmentShapes([
      { a: "A", b: "B", coordinates: [P.A, P.B] },
      { a: "B", b: "C", coordinates: [P.B, P.C] },
      { a: "C", b: "A", coordinates: [P.C, [121.01, 24.01], P.A] },
    ]);
    const r = assembleLine(["A", "B", "C", "A"], pos, idx);
    expect(r.traced).toHaveLength(1);
    expect(r.traced[0].at(-1)).toEqual(P.A);
  });
});

describe("路段線型靜態檔", () => {
  const file = `public/data/${manifest.geometry.file}`;
  const body = readFileSync(file, "utf8");
  const data = railGeometrySchema.parse(JSON.parse(body));

  it("檔案雜湊、檔名與筆數和 manifest 一致", () => {
    const sha = createHash("sha256").update(body).digest("hex");
    expect(sha).toBe(manifest.geometry.sha256);
    expect(manifest.geometry.file).toBe(`rail-geometry-${sha.slice(0, 8)}.json`);
    expect(data.segments).toHaveLength(manifest.geometry.segments);
    expect(data.attribution).toContain("OpenStreetMap");
  });

  it("瀏覽器端的輕量檢查接受實際檔案、拒絕格式不符的內容", () => {
    expect(parseRailGeometry(JSON.parse(body))).toHaveLength(manifest.geometry.segments);
    const seg = { system: "x", a: "A", b: "B", coordinates: [P.A, P.B] };
    expect(parseRailGeometry({ segments: [seg] })).toEqual([seg]);
    expect(parseRailGeometry(null)).toBeNull();
    expect(parseRailGeometry({ segments: "x" })).toBeNull();
    expect(parseRailGeometry({ segments: [{ ...seg, a: "" }] })).toBeNull();
    expect(parseRailGeometry({ segments: [{ ...seg, coordinates: [P.A] }] })).toBeNull();
    expect(parseRailGeometry({ segments: [{ ...seg, coordinates: [P.A, [200, 24]] }] })).toBeNull();
    expect(
      parseRailGeometry({ segments: [{ ...seg, coordinates: [P.A, ["121", 24]] }] }),
    ).toBeNull();
  });

  it("每條線型都對應資料庫匯出的路段，且兩端貼近車站", () => {
    const net = getRailNetwork();
    const keys = new Set(net.segments.map((s) => `${s.a}|${s.b}`));
    const map = buildMapData(net);
    const coord = new Map(map.stations.map((s) => [s.code, [s.lon, s.lat] as Position]));
    const far: string[] = [];
    for (const s of data.segments) {
      expect(keys.has(`${s.a}|${s.b}`), `${s.a}|${s.b}`).toBe(true);
      // 線型端點是吸附到軌道的位置，離車站座標不超過吸附門檻（300 公尺，約 0.003°）
      const [a, b] = [coord.get(s.a)!, coord.get(s.b)!];
      const start = s.coordinates[0];
      const end = s.coordinates.at(-1)!;
      if (Math.hypot(start[0] - a[0], start[1] - a[1]) > 0.003) far.push(`${s.a}（${s.a}|${s.b}）`);
      if (Math.hypot(end[0] - b[0], end[1] - b[1]) > 0.003) far.push(`${s.b}（${s.a}|${s.b}）`);
    }
    expect(far).toEqual([]);
  });

  it("所有路線組裝後都沒有直線示意的路段", () => {
    const map = buildMapData(getRailNetwork());
    const index = indexSegmentShapes(data.segments);
    const coord = new Map(map.stations.map((s) => [s.code, [s.lon, s.lat] as Position]));
    const approximate = map.lines.flatMap((l) =>
      assembleLine(l.stations, (c) => coord.get(c), index).approximate.map(() => l.line),
    );
    expect(approximate).toEqual([]);
  });
});
