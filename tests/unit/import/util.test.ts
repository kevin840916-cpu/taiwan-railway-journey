import { describe, expect, it } from "vitest";
import { isWithinTaiwan, normalizedSnapshotSchema } from "../../../scripts/import/model.mts";
import {
  distanceMeters,
  isLowerConfidence,
  lengthFromKmMarkers,
  segmentExternalId,
  sha256,
  slugify,
  stableStringify,
} from "../../../scripts/import/util.mts";

describe("stableStringify / sha256（冪等判斷依據）", () => {
  it("鍵順序不影響結果", () => {
    expect(stableStringify({ b: 1, a: [1, { d: 2, c: 3 }] })).toBe(
      stableStringify({ a: [1, { c: 3, d: 2 }], b: 1 }),
    );
    expect(sha256({ x: 1, y: null })).toBe(sha256({ y: null, x: 1 }));
  });
  it("undefined 欄位視同不存在；陣列順序有意義", () => {
    expect(stableStringify({ a: 1, b: undefined })).toBe(stableStringify({ a: 1 }));
    expect(sha256([1, 2])).not.toBe(sha256([2, 1]));
  });
});

describe("slugify（產生永久 code 片段）", () => {
  it("轉小寫並只保留英數與連字號", () => {
    expect(slugify("BL12")).toBe("bl12");
    expect(slugify(" R 22A ")).toBe("r-22a");
    expect(slugify("1000")).toBe("1000");
  });
  it("全為非英數字元時以雜湊片段代替", () => {
    expect(slugify("臺北")).toMatch(/^x[0-9a-f]{8}$/);
  });
});

describe("距離與里程", () => {
  it("大圓距離：經度 0.01 度在北緯 24 度約 1 公里", () => {
    expect(distanceMeters({ lon: 121, lat: 24 }, { lon: 121.01, lat: 24 })).toBeGreaterThan(1000);
    expect(distanceMeters({ lon: 121, lat: 24 }, { lon: 121.01, lat: 24 })).toBeLessThan(1030);
  });
  it("累積里程差（公尺）；缺值或非正值回傳 null", () => {
    expect(lengthFromKmMarkers(1.2, 2.5)).toBe(1300);
    expect(lengthFromKmMarkers(2.5, 1.2)).toBe(1300);
    expect(lengthFromKmMarkers(null, 1)).toBeNull();
    expect(lengthFromKmMarkers(1, 1)).toBeNull();
  });
  it("路段外部鍵與方向無關", () => {
    expect(segmentExternalId("B", "A")).toBe("A~B");
    expect(segmentExternalId("A", "B")).toBe("A~B");
  });
});

describe("可信度比較", () => {
  it("B 低於 A；A 不低於 B；同級不算較低", () => {
    expect(isLowerConfidence("B", "A")).toBe(true);
    expect(isLowerConfidence("A", "B")).toBe(false);
    expect(isLowerConfidence("C", "C")).toBe(false);
  });
});

describe("正規化快照驗證", () => {
  const base = {
    sourceCode: "tdx",
    systemCode: "trtc",
    stations: [{ externalId: "S1", nameZh: "甲" }],
  };

  it("補上預設值", () => {
    const snap = normalizedSnapshotSchema.parse(base);
    expect(snap.stations[0]).toMatchObject({ nameEn: null, position: null, confidence: null });
    expect(snap.lines).toEqual([]);
  });

  it("拒絕重複代碼與懸空參照", () => {
    expect(() =>
      normalizedSnapshotSchema.parse({
        ...base,
        stations: [...base.stations, { externalId: "S1", nameZh: "乙" }],
      }),
    ).toThrow(/車站外部代碼重複/);
    expect(() =>
      normalizedSnapshotSchema.parse({
        ...base,
        lines: [{ externalId: "L1" }],
        lineStations: [{ lineExternalId: "L1", seq: 1, stationExternalId: "S9" }],
      }),
    ).toThrow(/不存在的車站/);
  });

  it("臺灣範圍檢查", () => {
    expect(isWithinTaiwan({ lon: 121.5, lat: 25 })).toBe(true);
    expect(isWithinTaiwan({ lon: 0, lat: 0 })).toBe(false);
    expect(isWithinTaiwan({ lon: 25, lat: 121.5 })).toBe(false);
  });
});
