// 搜尋（含舊站名，3-2）、附近車站（3-3）、路線站序圖（3-5）的純邏輯，以虛構資料驗證。
import { describe, expect, it } from "vitest";
import { buildLineDiagram } from "@/domain/rail/line-diagram";
import { distanceMeters, formatDistance, nearby } from "@/domain/rail/nearby";
import { normalizeQuery, searchStations } from "@/domain/rail/search";

const stations = [
  { code: "x-1", nameZh: "臺北", nameEn: "Taipei" },
  { code: "y-1", nameZh: "台北車站", nameEn: "Taipei Main Station" },
  { code: "y-2", nameZh: "北投", nameEn: "Beitou" },
  {
    code: "z-1",
    nameZh: "虛構新名",
    nameEn: null,
    aliases: [{ name: "虛構舊名", type: "former_name" }],
  },
];

describe("searchStations", () => {
  it("臺／台視為相同，忽略結尾「站」與「車站」", () => {
    expect(normalizeQuery("臺北車站")).toBe("台北");
    expect(searchStations(stations, "台北").map((h) => h.station.code)).toEqual(["x-1", "y-1"]);
  });

  it("英文名不分大小寫", () => {
    expect(searchStations(stations, "beitou")[0].station.code).toBe("y-2");
  });

  it("命中舊站名時回傳別名，畫面據此標示「舊名：○○」", () => {
    const [hit] = searchStations(stations, "舊名");
    expect(hit.station.code).toBe("z-1");
    expect(hit.matchedAlias).toEqual({ name: "虛構舊名", type: "former_name" });
  });

  it("站名本身命中時不標示舊名", () => {
    expect(searchStations(stations, "虛構新名")[0].matchedAlias).toBeNull();
  });

  it("開頭相符排在包含之前；空白查詢不回傳", () => {
    expect(searchStations(stations, "北").map((h) => h.station.code)).toEqual([
      "y-2",
      "x-1",
      "y-1",
    ]);
    expect(searchStations(stations, "  ")).toEqual([]);
  });
});

describe("nearby", () => {
  const pts = [
    { id: "a", p: { lon: 121.0, lat: 24.0 } },
    { id: "b", p: { lon: 121.01, lat: 24.0 } }, // 約 1 公里
    { id: "c", p: { lon: 121.1, lat: 24.0 } }, // 約 10 公里
    { id: "d", p: null },
  ];

  it("距離計算與排序、半徑篩選、略過沒有座標者", () => {
    expect(distanceMeters({ lon: 121, lat: 24 }, { lon: 121.01, lat: 24 })).toBeCloseTo(1016, -1);
    const out = nearby({ lon: 121.0, lat: 24.0 }, pts, (x) => x.p, { radiusM: 3000 });
    expect(out.map((r) => r.item.id)).toEqual(["a", "b"]);
    expect(out[0].distanceM).toBe(0);
  });

  it("距離文字", () => {
    expect(formatDistance(850)).toBe("850 公尺");
    expect(formatDistance(1234)).toBe("1.2 公里");
  });
});

describe("buildLineDiagram（3-5，虛構路網）", () => {
  it("一般路線", () => {
    const d = buildLineDiagram({
      isLoop: false,
      variants: [{ id: "main", stations: ["A", "B", "C"] }],
    });
    expect(d).toMatchObject({
      main: ["A", "B", "C"],
      loopsBackTo: null,
      branches: [],
      uniqueStationCount: 3,
    });
  });

  it("環狀線標示回到起點", () => {
    const d = buildLineDiagram({
      isLoop: true,
      variants: [{ id: "main", stations: ["A", "B", "C", "D"] }],
    });
    expect(d.loopsBackTo).toBe("A");
  });

  it("末端分岔：只列分岔獨有的車站，並標示分歧站；共用站只算一次", () => {
    const d = buildLineDiagram({
      isLoop: false,
      variants: [
        { id: "main", stations: ["A", "B", "C", "D"] },
        { id: "fork", stations: ["A", "B", "X", "Y"] },
      ],
    });
    expect(d.branches).toEqual([{ variant: "fork", forkFrom: "B", stations: ["X", "Y"] }]);
    expect(d.uniqueStationCount).toBe(6);
  });

  it("起點分岔：由分歧站往外列", () => {
    const d = buildLineDiagram({
      isLoop: false,
      variants: [
        { id: "main", stations: ["A", "B", "C", "D"] },
        { id: "fork", stations: ["P", "Q", "C", "D"] },
      ],
    });
    expect(d.branches).toEqual([{ variant: "fork", forkFrom: "C", stations: ["Q", "P"] }]);
  });
});
