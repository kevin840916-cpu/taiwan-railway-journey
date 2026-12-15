// 路線累計里程（BR-12、BR-13、D-60）。站碼與長度為虛構。
import { describe, expect, it } from "vitest";
import { lineLengthKm, segmentLengthLookup, variantKm } from "@/domain/rail/line-km";

const lengthOf = segmentLengthLookup([
  { a: "B", b: "A", lengthM: 1200, lengthSource: "geometry" },
  { a: "B", b: "C", lengthM: 800, lengthSource: "official" },
  { a: "C", b: "D", lengthM: null, lengthSource: "none" },
  { a: "C", b: "A", lengthM: 1500, lengthSource: "geometry" },
]);

describe("variantKm", () => {
  it("有官方累計里程時直接使用，不標示估算", () => {
    expect(variantKm({ stations: ["A", "B"], km: [0, 1.3] }, lengthOf)).toEqual({
      km: [0, 1.3],
      estimated: false,
    });
  });

  it("沒有官方里程時以路段長度累加（不分方向），含線型長度即為估算", () => {
    expect(variantKm({ stations: ["A", "B", "C"] }, lengthOf)).toEqual({
      km: [0, 1.2, 2],
      estimated: true,
    });
  });

  it("全部是官方路段長度時，累加結果不是估算", () => {
    expect(variantKm({ stations: ["B", "C"] }, lengthOf).estimated).toBe(false);
  });

  it("遇到沒有長度的路段，之後各站為 null，不跳過", () => {
    expect(variantKm({ stations: ["A", "B", "C", "D", "A"] }, lengthOf).km).toEqual([
      0,
      1.2,
      2,
      null,
      null,
    ]);
  });

  it("全部路段都沒有長度時不顯示 0", () => {
    expect(variantKm({ stations: ["C", "D"] }, lengthOf)).toEqual({
      km: [null, null],
      estimated: false,
    });
  });
});

describe("lineLengthKm", () => {
  it("環狀線加上回到起點的路段", () => {
    const line = { isLoop: true, variants: [{ id: "main", stations: ["A", "B", "C"] }] };
    const main = variantKm(line.variants[0], lengthOf);
    expect(lineLengthKm(line, main, lengthOf)).toBeCloseTo(3.5);
  });

  it("一般路線為主線最後一站的累計", () => {
    const line = { isLoop: false, variants: [{ id: "main", stations: ["A", "B"] }] };
    expect(lineLengthKm(line, variantKm(line.variants[0], lengthOf), lengthOf)).toBeCloseTo(1.2);
  });
});
