// 乘車路徑（BR-11、D-14）：以虛構路網驗證，與 tests/db/journal-fixture.mts 的形狀相同。
//   m1 ─ m2 ─ m3 ─ m4 ─ m9
//        │         │
//        └── m5 ───┘        m2→m4：經 m3 為 3000、經 m5 為 3200（相近，需選擇）
//   x1 ─ x2（與其他車站不相連）
import { describe, expect, it } from "vitest";
import {
  distinguishingMarker,
  distinguishingStation,
  findRouteOptions,
  type RouteEdge,
  type RouteOption,
} from "@/domain/rail/route";

const edges: RouteEdge[] = [
  { a: "m1", b: "m2", lengthM: 1000 },
  { a: "m2", b: "m3", lengthM: 2000 },
  { a: "m3", b: "m4", lengthM: 1000 },
  { a: "m4", b: "m5", lengthM: 1500 },
  { a: "m2", b: "m5", lengthM: 1700 },
  { a: "m4", b: "m9", lengthM: 500 },
  { a: "x1", b: "x2", lengthM: null },
];

describe("findRouteOptions", () => {
  it("只有一條路徑時只回傳一個選項", () => {
    const r = findRouteOptions(edges, ["m1", "m2"]);
    expect(r).toEqual({
      ok: true,
      options: [{ stations: ["m1", "m2"], lengthM: 1000, hasMissingLength: false }],
    });
  });

  it("BR-11：兩條長度相近的路徑都列出，由短到長", () => {
    const r = findRouteOptions(edges, ["m1", "m9"]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.options.map((o) => o.stations)).toEqual([
      ["m1", "m2", "m3", "m4", "m9"],
      ["m1", "m2", "m5", "m4", "m9"],
    ]);
    expect(r.options.map((o) => o.lengthM)).toEqual([4500, 4700]);
    expect(distinguishingStation(r.options[0]!, r.options)).toBe("m3");
    expect(distinguishingStation(r.options[1]!, r.options)).toBe("m5");
  });

  it("繞遠路超過容許倍數的路徑不列出", () => {
    const r = findRouteOptions(edges, ["m1", "m9"], { tolerance: 1.01 });
    expect(r.ok && r.options.map((o) => o.stations)).toEqual([["m1", "m2", "m3", "m4", "m9"]]);
  });

  it("指定經由站時只走經由站", () => {
    const r = findRouteOptions(edges, ["m1", "m5", "m9"]);
    expect(r.ok && r.options.map((o) => o.stations)).toEqual([["m1", "m2", "m5", "m4", "m9"]]);
  });

  it("D-14：上下車同站必須有經由站；有經由站時可以繞一圈", () => {
    expect(findRouteOptions(edges, ["m2", "m2"])).toEqual({
      ok: false,
      reason: "same-station-needs-via",
    });
    const r = findRouteOptions(edges, ["m2", "m3", "m5", "m2"]);
    expect(r.ok && r.options[0]!.stations).toEqual(["m2", "m3", "m4", "m5", "m2"]);
  });

  it("不相連、未知車站、少於兩站時回報原因", () => {
    expect(findRouteOptions(edges, ["m1", "x1"])).toMatchObject({
      ok: false,
      reason: "disconnected",
    });
    expect(findRouteOptions(edges, ["m1", "zz"])).toMatchObject({
      ok: false,
      reason: "unknown-station",
      station: "zz",
    });
    expect(findRouteOptions(edges, ["m1"])).toMatchObject({
      ok: false,
      reason: "too-few-stations",
    });
  });

  it("路段沒有長度時標示，長度以系統平均補上只用於排序", () => {
    const r = findRouteOptions(edges, ["x1", "x2"]);
    expect(r.ok && r.options[0]!.hasMissingLength).toBe(true);
  });

  it("沒有獨有車站時，改用獨有路段區分（例如只差一段連絡線）", () => {
    const opt = (stations: string[]): RouteOption => ({
      stations,
      lengthM: 0,
      hasMissingLength: false,
    });
    const direct = opt(["a", "b", "c"]);
    const viaLink = opt(["a", "b", "d", "c"]);
    const other = opt(["a", "d", "c"]);
    expect(distinguishingMarker(direct, [direct, viaLink, other])).toEqual({
      kind: "edge",
      a: "b",
      b: "c",
    });
    expect(distinguishingMarker(viaLink, [direct, viaLink, other])).toEqual({
      kind: "edge",
      a: "b",
      b: "d",
    });
  });
});
