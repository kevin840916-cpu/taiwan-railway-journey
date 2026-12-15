// data.gov.tw 林鐵轉接器：以「依使用者提供檔案結構撰寫的虛構資料」測試正規化。
// 站碼、站名、座標皆為虛構，不代表任何真實車站。
import { describe, expect, it } from "vitest";
import {
  afrScopeSchema,
  loadAfrScope,
  normalizeAfr,
  readAfrRaw,
  renderAfrAppendix,
  type AfrScope,
} from "../../../scripts/import/datagov/afr.mts";
import { normalizedSnapshotSchema } from "../../../scripts/import/model.mts";

const stations = [
  {
    StationID: 901,
    StationName_Zh_tw: "虛構起站",
    StationName_En: "Fict A",
    PositionLatitude: "23.40",
    PositionLongitude: "120.70",
    StationAddress: "虛構路 1 號",
  },
  {
    StationID: 902,
    StationName_Zh_tw: "虛構中站",
    StationName_En: "",
    PositionLatitude: "23.41",
    PositionLongitude: "120.71",
    StationAddress: "",
  },
  {
    StationID: 903,
    StationName_Zh_tw: "虛構終站",
    StationName_En: "Fict C",
    PositionLatitude: "23.42",
    PositionLongitude: "120.72",
  },
  {
    StationID: 904,
    StationName_Zh_tw: "虛構分道",
    StationName_En: "Switch",
    PositionLatitude: "23.43",
    PositionLongitude: "120.73",
  },
  {
    StationID: 905,
    StationName_Zh_tw: "虛構孤站",
    StationName_En: "Fict E",
    PositionLatitude: "",
    PositionLongitude: "",
  },
];

const lineStations = [
  { LineID: "1", Sequence: "2", StationID: "902", CumulativeDistance: " " },
  { LineID: "1", Sequence: "1", StationID: "901", CumulativeDistance: " " },
  { LineID: "1", Sequence: "3", StationID: "903", CumulativeDistance: " " },
  { LineID: "2", Sequence: "1", StationID: "903", CumulativeDistance: " " },
  { LineID: "2", Sequence: "2", StationID: "902", CumulativeDistance: " " },
];

const scope: AfrScope = afrScopeSchema.parse({
  system: "afr",
  lines: [
    {
      sourceLineId: "1",
      id: "fict-main",
      nameZh: "虛構線",
      kind: "branch",
      evidence: "虛構佐證：測試用文字，不代表任何官方頁面",
    },
  ],
  excludedLines: [{ sourceLineId: "2", reason: "測試用排除" }],
  excludedStations: [{ code: "904", reason: "測試用排除分道" }],
});

describe("normalizeAfr", () => {
  const { snapshot, issues, summary } = normalizeAfr({ stations, lineStations }, scope);

  it("產生合法的正規化快照", () => {
    expect(() => normalizedSnapshotSchema.parse(snapshot)).not.toThrow();
    expect(snapshot.sourceCode).toBe("data-gov-tw");
    expect(snapshot.systemCode).toBe("afr");
  });

  it("收錄路線依 Sequence 排序，seq 從 0 起算，不填里程", () => {
    expect(
      (snapshot.lineStations ?? []).map((r) => [r.seq, r.stationExternalId, r.kmMarker]),
    ).toEqual([
      [0, "901", null],
      [1, "902", null],
      [2, "903", null],
    ]);
    expect(snapshot.lines).toEqual([
      { externalId: "fict-main", nameZh: "虛構線", lineKind: "branch" },
    ]);
  });

  it("排除的站不匯入；不在收錄路線上的站仍匯入並列入摘要", () => {
    const codes = snapshot.stations.map((s) => s.externalId);
    expect(codes).not.toContain("904");
    expect(codes).toContain("905");
    expect(summary.stationsWithoutLine).toEqual([{ code: "905", name: "虛構孤站" }]);
    expect(summary.excludedStations[0]).toMatchObject({ code: "904", name: "虛構分道" });
  });

  it("排除的路線在摘要中依站序列出站名", () => {
    expect(summary.excludedLines).toEqual([
      { sourceLineId: "2", reason: "測試用排除", stations: ["虛構終站", "虛構中站"] },
    ]);
  });

  it("空白的英文名、地址轉為 null；座標無法解析時列為問題而非猜測", () => {
    const s902 = snapshot.stations.find((s) => s.externalId === "902");
    expect(s902?.nameEn).toBeNull();
    expect(s902?.address).toBeNull();
    const s905 = snapshot.stations.find((s) => s.externalId === "905");
    expect(s905?.position).toBeNull();
    expect(issues.some((i) => i.includes("905") && i.includes("座標"))).toBe(true);
  });

  it("里程欄全部空白時標示無里程", () => {
    expect(summary.noDistance).toBe(true);
    expect(issues.some((i) => i.includes("CumulativeDistance"))).toBe(true);
  });

  it("每座車站都附上來源說明", () => {
    expect(snapshot.stations.every((s) => s.sourceNote?.includes("data.gov.tw"))).toBe(true);
  });

  it("附錄列出排除路線、排除站與未掛路線的站", () => {
    const md = renderAfrAppendix(summary);
    expect(md).toContain("虛構終站 → 虛構中站");
    expect(md).toContain("| 904 | 虛構分道 |");
    expect(md).toContain("| 905 | 虛構孤站 |");
  });
});

describe("normalizeAfr 的防呆", () => {
  it("出現範圍檔沒有的 LineID 時停止", () => {
    const extra = [...lineStations, { LineID: "9", Sequence: "1", StationID: "901" }];
    expect(() => normalizeAfr({ stations, lineStations: extra }, scope)).toThrow(/LineID：9/);
  });

  it("收錄路線經過排除的站時停止", () => {
    const bad = [...lineStations, { LineID: "1", Sequence: "4", StationID: "904" }];
    expect(() => normalizeAfr({ stations, lineStations: bad }, scope)).toThrow(/已排除的站碼 904/);
  });

  it("站序重複時停止", () => {
    const dup = [...lineStations, { LineID: "1", Sequence: "3", StationID: "905" }];
    expect(() => normalizeAfr({ stations, lineStations: dup }, scope)).toThrow(/站序/);
  });

  it("站碼在車站資料查不到時停止", () => {
    const missing = [...lineStations, { LineID: "1", Sequence: "4", StationID: "999" }];
    expect(() => normalizeAfr({ stations, lineStations: missing }, scope)).toThrow(/999/);
  });

  it("範圍檔的 LineID 重複時無法通過驗證", () => {
    expect(() =>
      afrScopeSchema.parse({
        system: "afr",
        lines: [
          { sourceLineId: "1", id: "a", nameZh: "甲", kind: "branch", evidence: "0123456789ab" },
        ],
        excludedLines: [{ sourceLineId: "1", reason: "重複" }],
      }),
    ).toThrow();
  });
});

describe("normalizeAfr 的整理路線（curatedLines）", () => {
  const base = {
    system: "afr",
    lines: [],
    excludedLines: [
      { sourceLineId: "1", reason: "測試：站序不完整" },
      { sourceLineId: "2", reason: "測試用排除" },
    ],
    excludedStations: [{ code: "904", reason: "測試用排除分道" }],
  };
  const curated = (stations: string[], extra: Record<string, unknown> = {}) =>
    afrScopeSchema.parse({
      ...base,
      curatedLines: [
        {
          id: "fict-full",
          nameZh: "虛構本線",
          kind: "main",
          replacesSourceLineId: "1",
          stations,
          evidence: "虛構佐證：測試用文字，不代表任何官方頁面",
          ...extra,
        },
      ],
    });

  it("依範圍檔順序建立站序，並列出比開放資料多出的站", () => {
    const { snapshot, issues, summary } = normalizeAfr(
      { stations, lineStations },
      curated(["901", "902", "903", "905"]),
    );
    expect(() => normalizedSnapshotSchema.parse(snapshot)).not.toThrow();
    expect((snapshot.lineStations ?? []).map((r) => [r.seq, r.stationExternalId])).toEqual([
      [0, "901"],
      [1, "902"],
      [2, "903"],
      [3, "905"],
    ]);
    expect(snapshot.lines?.[0]).toMatchObject({ externalId: "fict-full", lineKind: "main" });
    expect(issues.some((i) => i.includes("多出 虛構孤站"))).toBe(true);
    expect(summary.stationsWithoutLine).toEqual([]);
  });

  it("開放資料的舊站序未依序出現時停止", () => {
    expect(() =>
      normalizeAfr({ stations, lineStations }, curated(["901", "903", "902", "905"])),
    ).toThrow(/站序不一致/);
    expect(() => normalizeAfr({ stations, lineStations }, curated(["901", "902", "905"]))).toThrow(
      /站序不一致/,
    );
  });

  it("經過已排除的站或查不到的站時停止", () => {
    expect(() =>
      normalizeAfr({ stations, lineStations }, curated(["901", "902", "903", "904"])),
    ).toThrow(/已排除的站碼 904/);
    expect(() =>
      normalizeAfr({ stations, lineStations }, curated(["901", "902", "903", "999"])),
    ).toThrow(/999/);
  });

  it("整理路線附官方里程時寫入 kmMarker", () => {
    const { snapshot } = normalizeAfr(
      { stations, lineStations },
      curated(["901", "902", "903", "905"], { km: [0, 1.5, 4, 5.25] }),
    );
    expect((snapshot.lineStations ?? []).map((r) => r.kmMarker)).toEqual([0, 1.5, 4, 5.25]);
  });

  it("範圍檔驗證：km 數量不符或未遞增時無法通過", () => {
    expect(() => curated(["901", "902", "903"], { km: [0, 1] })).toThrow(/數量/);
    expect(() => curated(["901", "902", "903"], { km: [0, 2, 2] })).toThrow(/遞增/);
  });

  it("範圍檔驗證：站碼重複、取代的 LineID 未列在排除清單時無法通過", () => {
    expect(() => curated(["901", "902", "902", "903"])).toThrow(/站碼重複/);
    expect(() => curated(["901", "902", "903"], { replacesSourceLineId: "9" })).toThrow(
      /必須列在 excludedLines/,
    );
  });
});

describe("版控中的林鐵範圍檔與原始檔", () => {
  it("範圍檔可解析，且原始檔的每個 LineID 都已收錄或排除", async () => {
    const realScope = await loadAfrScope();
    const raw = await readAfrRaw();
    const { snapshot } = normalizeAfr(raw, realScope, { manifest: raw.manifest });
    expect(() => normalizedSnapshotSchema.parse(snapshot)).not.toThrow();
    expect(raw.manifest.datasets.map((d) => d.datasetId).sort()).toEqual([136446, 139579]);
    const main = (snapshot.lineStations ?? []).filter((r) => r.lineExternalId === "main");
    expect(main).toHaveLength(16);
    expect(main[0]?.stationExternalId).toBe("360");
    expect(main[15]?.stationExternalId).toBe("378");
    expect(main[0]?.kmMarker).toBe(0);
    expect(main[15]?.kmMarker).toBe(71.6);
    const zhushan = (snapshot.lineStations ?? []).filter((r) => r.lineExternalId === "zhushan");
    expect(zhushan.map((r) => r.stationExternalId)).toEqual(["378", "379", "380", "381"]);
  });
});
