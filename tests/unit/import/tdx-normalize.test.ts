// TDX 轉接器：以「依官方 Swagger 結構撰寫的虛構回應」測試正規化（站名、代碼、座標皆為虛構）。
// ⚠️ 真實 API 回應尚未驗證（Phase 2B 需金鑰）。
import { describe, expect, it } from "vitest";
import { normalizedSnapshotSchema } from "../../../scripts/import/model.mts";
import { normalizeColor, normalizeTdx } from "../../../scripts/import/tdx/normalize.mts";
import { TDX_SYSTEMS } from "../../../scripts/import/tdx/systems.mts";

const v2Stations = [
  {
    StationUID: "TEST-T1",
    StationID: "T1",
    StationName: { Zh_tw: "虛構一站", En: "Fictional 1" },
    StationPosition: { PositionLon: 121.1, PositionLat: 24.1 },
    StationAddress: " 虛構路 1 號 ",
  },
  {
    StationID: "T2",
    StationName: { Zh_tw: "虛構二站" },
    StationPosition: { PositionLon: 121.11, PositionLat: 24.1 },
  },
  { StationID: "T3", StationName: { Zh_tw: "" } },
];

describe("normalizeTdx（v2 捷運格式）", () => {
  const { snapshot, issues } = normalizeTdx("trtc", TDX_SYSTEMS.trtc, {
    station: v2Stations,
    line: [{ LineID: "X", LineName: { Zh_tw: "虛構線" }, LineColor: "e3002c", IsBranch: false }],
    stationOfLine: [
      {
        LineID: "X",
        Stations: [
          { Sequence: 1, StationID: "T1", CumulativeDistance: 0 },
          { Sequence: 2, StationID: "T2", CumulativeDistance: 1.5 },
          { Sequence: 3, StationID: "T9" },
        ],
      },
    ],
    s2sDistance: [
      {
        LineID: "X",
        Stations: [{ Distance: 1.4, From: { StationID: "T1" }, To: { StationID: "T2" } }],
      },
    ],
  });
  const parsed = normalizedSnapshotSchema.parse(snapshot);

  it("轉換車站並略過缺中文名稱者", () => {
    expect(parsed.stations.map((s) => s.externalId)).toEqual(["T1", "T2"]);
    expect(parsed.stations[0]).toMatchObject({
      nameZh: "虛構一站",
      nameEn: "Fictional 1",
      address: "虛構路 1 號",
      position: { lon: 121.1, lat: 24.1 },
    });
    expect(issues).toContain("車站 T3 缺中文名稱，略過");
  });

  it("路線顏色正規化、支線旗標轉為 line_kind", () => {
    expect(parsed.lines[0]).toMatchObject({
      externalId: "X",
      nameZh: "虛構線",
      color: "#E3002C",
      lineKind: "main",
    });
  });

  it("站序引用未知車站時略過並列入問題，不猜測", () => {
    expect(parsed.lineStations.map((x) => x.stationExternalId)).toEqual(["T1", "T2"]);
    expect(issues.some((i) => i.includes("T9"))).toBe(true);
  });

  it("站間距離", () => {
    expect(parsed.distances).toEqual([
      { fromStationExternalId: "T1", toStationExternalId: "T2", km: 1.4 },
    ]);
  });
});

describe("normalizeTdx（v3 包裝格式、無 Line 端點）", () => {
  it("v3 由包裝欄位取陣列", () => {
    const { snapshot } = normalizeTdx("tra", TDX_SYSTEMS.tra, {
      station: { UpdateTime: "x", Stations: v2Stations.slice(0, 2) },
      line: { Lines: [{ LineID: "L", LineName: { Zh_tw: "虛構幹線" }, IsBranch: true }] },
      stationOfLine: {
        StationOfLines: [
          {
            LineID: "L",
            Stations: [
              { Sequence: 1, StationID: "T1", CumulativeDistance: 0 },
              { Sequence: 2, StationID: "T2", CumulativeDistance: 3 },
            ],
          },
        ],
      },
      s2sDistance: null,
    });
    const parsed = normalizedSnapshotSchema.parse(snapshot);
    expect(parsed.lines[0].lineKind).toBe("branch");
    expect(parsed.lineStations.map((x) => x.kmMarker)).toEqual([0, 3]);
  });

  it("高鐵沒有 Line 端點：由站序推得路線代碼，名稱留空", () => {
    const { snapshot } = normalizeTdx("thsr", TDX_SYSTEMS.thsr, {
      station: v2Stations.slice(0, 2),
      line: null,
      stationOfLine: [
        {
          LineID: "HSR",
          Stations: [
            { Sequence: 1, StationID: "T1" },
            { Sequence: 2, StationID: "T2" },
          ],
        },
      ],
      s2sDistance: null,
    });
    const parsed = normalizedSnapshotSchema.parse(snapshot);
    expect(parsed.lines).toEqual([expect.objectContaining({ externalId: "HSR", nameZh: null })]);
  });

  it("同一路線出現多組站序時以 variant 區分", () => {
    const { snapshot } = normalizeTdx("trtc", TDX_SYSTEMS.trtc, {
      station: v2Stations.slice(0, 2),
      line: [{ LineID: "R" }],
      stationOfLine: [
        {
          LineID: "R",
          LineNo: "R",
          Stations: [
            { Sequence: 1, StationID: "T1" },
            { Sequence: 2, StationID: "T2" },
          ],
        },
        { LineID: "R", LineNo: "R-1", Stations: [{ Sequence: 1, StationID: "T2" }] },
      ],
      s2sDistance: null,
    });
    const parsed = normalizedSnapshotSchema.parse(snapshot);
    expect([...new Set(parsed.lineStations.map((x) => x.variant))]).toEqual(["r", "r-1"]);
  });
});

describe("normalizeColor", () => {
  it.each([
    ["#e3002c", "#E3002C"],
    ["E3002C", "#E3002C"],
    ["red", null],
    [null, null],
  ])("%s → %s", (input, expected) => {
    expect(normalizeColor(input)).toBe(expected);
  });
});

describe("TDX 系統對照（D-25、D-26）", () => {
  it("涵蓋 11 個 TDX 系統、不含貓空纜車與糖鐵", () => {
    expect(Object.keys(TDX_SYSTEMS).sort()).toEqual(
      [
        "afr",
        "klrt",
        "krtc",
        "ntalrt",
        "ntdlrt",
        "ntmc",
        "thsr",
        "tmrt",
        "tra",
        "trtc",
        "tymc",
      ].sort(),
    );
    expect(JSON.stringify(TDX_SYSTEMS)).not.toContain("TRTCMG");
  });
});
