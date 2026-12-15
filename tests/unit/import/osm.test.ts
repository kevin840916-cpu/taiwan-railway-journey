// OpenStreetMap 轉接器：以虛構的 OSM 元素測試精簡與正規化。
// 元素編號、站名、座標皆為虛構，不代表任何真實車站。
import { describe, expect, it } from "vitest";
import { normalizedSnapshotSchema } from "../../../scripts/import/model.mts";
import {
  loadOsmScope,
  normalizeOsm,
  osmScopeSchema,
  readOsmSource,
  renderOsmAppendix,
  trimOverpass,
  type OsmElement,
} from "../../../scripts/import/osm/osm.mts";

const elements: OsmElement[] = [
  { type: "node", id: 11, lat: 24.1, lon: 121.1, tags: { name: "虛構甲", "name:en": "Fict A" } },
  { type: "node", id: 12, lat: 24.2, lon: 121.2, tags: { name: "虛構乙" } },
  { type: "way", id: 13, center: { lat: 24.3, lon: 121.3 }, tags: { name: "虛構丙站" } },
  { type: "node", id: 14, lat: 24.4, lon: 121.4, tags: { name: "虛構糖鐵站" } },
];

const baseScope = {
  system: "fict",
  overpassQuery: "[out:json];node(1);out tags center;",
  stations: [
    { id: "a", osm: "node/11", nameZh: "虛構甲" },
    { id: "b", osm: "node/12", nameZh: "虛構乙" },
    { id: "c", osm: "way/13", nameZh: "虛構丙", osmName: "虛構丙站" },
  ],
  lines: [
    {
      id: "main",
      nameZh: "虛構線",
      kind: "main",
      stations: ["a", "b", "c"],
      evidence: "虛構佐證：測試用文字，不代表任何官方頁面",
    },
  ],
  ignoredOsm: [{ osm: "node/14", reason: "測試：不同業者" }],
};

describe("trimOverpass", () => {
  it("只保留必要標籤並依 type、id 排序", () => {
    const out = trimOverpass({
      osm3s: { timestamp_osm_base: "x" },
      elements: [
        { type: "way", id: 2, center: { lat: 1, lon: 2 }, tags: { name: "乙", foo: "bar" } },
        { type: "node", id: 9, lat: 3, lon: 4, tags: { name: "甲", "name:en": "A", note: "x" } },
      ],
    });
    expect(out).toEqual([
      { type: "node", id: 9, lat: 3, lon: 4, tags: { name: "甲", "name:en": "A" } },
      { type: "way", id: 2, center: { lat: 1, lon: 2 }, tags: { name: "乙" } },
    ]);
  });
});

describe("normalizeOsm", () => {
  const scope = osmScopeSchema.parse(baseScope);
  const { snapshot, issues, summary } = normalizeOsm(elements, scope);

  it("產生合法的正規化快照，來源為 osm", () => {
    expect(() => normalizedSnapshotSchema.parse(snapshot)).not.toThrow();
    expect(snapshot.sourceCode).toBe("osm");
    expect(snapshot.systemCode).toBe("fict");
  });

  it("站名用範圍檔的官方站名，座標與英文名取自 OSM（way 用 center）", () => {
    expect(snapshot.stations.map((s) => [s.externalId, s.nameZh, s.nameEn, s.position])).toEqual([
      ["a", "虛構甲", "Fict A", { lon: 121.1, lat: 24.1 }],
      ["b", "虛構乙", null, { lon: 121.2, lat: 24.2 }],
      ["c", "虛構丙", null, { lon: 121.3, lat: 24.3 }],
    ]);
    expect(snapshot.stations[0]?.sourceNote).toContain("OpenStreetMap node/11");
  });

  it("依範圍檔建立站序，不填里程", () => {
    expect(
      (snapshot.lineStations ?? []).map((r) => [r.seq, r.stationExternalId, r.kmMarker]),
    ).toEqual([
      [0, "a", null],
      [1, "b", null],
      [2, "c", null],
    ]);
    expect(issues.some((i) => i.includes("沒有官方里程"))).toBe(true);
  });

  it("摘要列出名稱差異與排除的元素", () => {
    expect(summary.nameDiffs).toEqual([{ id: "c", nameZh: "虛構丙", osmName: "虛構丙站" }]);
    expect(summary.ignoredOsm).toEqual([
      { osm: "node/14", name: "虛構糖鐵站", reason: "測試：不同業者" },
    ]);
    expect(summary.unmappedOsm).toEqual([]);
    const md = renderOsmAppendix(scope, summary);
    expect(md).toContain("虛構甲 → 虛構乙 → 虛構丙");
    expect(md).toContain("| c | 虛構丙 | 虛構丙站 |");
  });

  it("OSM 有、範圍檔沒有的元素列為問題，不自動收錄", () => {
    const extra: OsmElement[] = [
      ...elements,
      { type: "node", id: 99, lat: 24.5, lon: 121.5, tags: { name: "虛構新站" } },
    ];
    const r = normalizeOsm(extra, scope);
    expect(r.summary.unmappedOsm).toEqual([{ osm: "node/99", name: "虛構新站" }]);
    expect(r.snapshot.stations.map((s) => s.externalId)).not.toContain("99");
    expect(r.issues.some((i) => i.includes("虛構新站"))).toBe(true);
  });
});

describe("normalizeOsm 的防呆", () => {
  it("OSM 名稱與官方站名不同且未註明時停止", () => {
    const scope = osmScopeSchema.parse({
      ...baseScope,
      stations: baseScope.stations.map((s) =>
        s.id === "c" ? { id: "c", osm: "way/13", nameZh: "虛構丙" } : s,
      ),
    });
    expect(() => normalizeOsm(elements, scope)).toThrow(/虛構丙站/);
  });

  it("對應的 OSM 元素不在擷取資料中時停止", () => {
    const scope = osmScopeSchema.parse({
      ...baseScope,
      stations: baseScope.stations.map((s) => (s.id === "a" ? { ...s, osm: "node/404" } : s)),
    });
    expect(() => normalizeOsm(elements, scope)).toThrow(/node\/404/);
  });

  it("範圍檔驗證：路線引用不存在的車站、車站或 OSM 元素重複時無法通過", () => {
    expect(() =>
      osmScopeSchema.parse({
        ...baseScope,
        lines: [{ ...baseScope.lines[0], stations: ["a", "zzz"] }],
      }),
    ).toThrow(/zzz/);
    expect(() =>
      osmScopeSchema.parse({
        ...baseScope,
        stations: [...baseScope.stations, { id: "a", osm: "node/77", nameZh: "重複" }],
      }),
    ).toThrow(/車站 id 重複/);
    expect(() =>
      osmScopeSchema.parse({ ...baseScope, ignoredOsm: [{ osm: "node/11", reason: "重複" }] }),
    ).toThrow(/OSM 元素重複/);
  });
});

describe("分岔型態（BR-14）與英文名覆寫", () => {
  const scope = osmScopeSchema.parse({
    ...baseScope,
    stations: [
      { id: "a", osm: "node/11", nameZh: "虛構甲", nameEn: null },
      { id: "b", osm: "node/12", nameZh: "虛構乙", nameEn: "Fict B Official" },
      { id: "c", osm: "way/13", nameZh: "虛構丙", osmName: "虛構丙站" },
    ],
    lines: [
      {
        ...baseScope.lines[0],
        stations: ["a", "b"],
        variants: [{ id: "fork", stations: ["a", "c"] }],
      },
    ],
  });
  const { snapshot } = normalizeOsm(elements, scope);

  it("每個型態各自從 0 連續編號", () => {
    expect(
      (snapshot.lineStations ?? []).map((r) => [r.variant, r.seq, r.stationExternalId]),
    ).toEqual([
      ["main", 0, "a"],
      ["main", 1, "b"],
      ["fork", 0, "a"],
      ["fork", 1, "c"],
    ]);
    expect(() => normalizedSnapshotSchema.parse(snapshot)).not.toThrow();
  });

  it("nameEn 覆寫 OSM 英文名；null 代表不顯示英文名；未填則沿用 OSM", () => {
    expect(snapshot.stations.map((s) => [s.externalId, s.nameEn])).toEqual([
      ["a", null],
      ["b", "Fict B Official"],
      ["c", null],
    ]);
    expect(renderOsmAppendix(scope, { unmappedOsm: [], ignoredOsm: [], nameDiffs: [] })).toContain(
      "分岔型態 `fork`",
    );
  });

  it("範圍檔驗證：型態不可叫 main、不可重複、車站必須存在", () => {
    const line = baseScope.lines[0];
    expect(() =>
      osmScopeSchema.parse({
        ...baseScope,
        lines: [{ ...line, variants: [{ id: "main", stations: ["a", "b"] }] }],
      }),
    ).toThrow(/main/);
    expect(() =>
      osmScopeSchema.parse({
        ...baseScope,
        lines: [
          {
            ...line,
            variants: [
              { id: "x", stations: ["a", "b"] },
              { id: "x", stations: ["a", "c"] },
            ],
          },
        ],
      }),
    ).toThrow(/variant 重複/);
    expect(() =>
      osmScopeSchema.parse({
        ...baseScope,
        lines: [{ ...line, variants: [{ id: "x", stations: ["a", "zzz"] }] }],
      }),
    ).toThrow(/zzz/);
  });
});

describe("版控中的高鐵範圍檔與 OSM 擷取檔", () => {
  it("可解析，12 站全部對上，沒有未對應的元素", async () => {
    const scope = await loadOsmScope("thsr");
    const { elements: real, manifest } = await readOsmSource("thsr");
    const { snapshot, summary } = normalizeOsm(real, scope, { manifest });
    expect(() => normalizedSnapshotSchema.parse(snapshot)).not.toThrow();
    expect(snapshot.stations).toHaveLength(12);
    expect(summary.unmappedOsm).toEqual([]);
    expect(manifest.license).toContain("ODbL");
  });
});

describe("版控中的台北捷運範圍檔與 OSM 擷取檔", () => {
  it("可解析，109 站全部對上，轉乘站只建一筆，中和新蘆線有蘆洲型態", async () => {
    const scope = await loadOsmScope("trtc");
    const { elements: real, manifest } = await readOsmSource("trtc");
    const { snapshot, summary } = normalizeOsm(real, scope, { manifest });
    expect(() => normalizedSnapshotSchema.parse(snapshot)).not.toThrow();
    expect(snapshot.stations).toHaveLength(109);
    expect(new Set(snapshot.stations.map((s) => s.nameZh)).size).toBe(109);
    expect(summary.unmappedOsm).toEqual([]);
    expect(scope.lines.map((l) => [l.id, l.stations.length])).toEqual([
      ["br", 24],
      ["r", 28],
      ["xinbeitou", 2],
      ["g", 19],
      ["xiaobitan", 2],
      ["o", 21],
      ["bl", 23],
    ]);
    const luzhou = (snapshot.lineStations ?? []).filter((r) => r.variant === "luzhou");
    expect(luzhou.map((r) => r.stationExternalId).slice(10)).toEqual([
      "r13",
      "o12",
      "o50",
      "o51",
      "o52",
      "o53",
      "o54",
    ]);
    expect(manifest.license).toContain("ODbL");
  });
});

describe("版控中的新北捷運、淡海輕軌、安坑輕軌、桃園捷運範圍檔與 OSM 擷取檔", () => {
  it.each([
    [
      "ntmc",
      26,
      [
        ["y", 14],
        ["lb", 12],
      ],
    ],
    ["ntdlrt", 14, [["v", 11]]],
    ["ntalrt", 9, [["k", 9]]],
    ["tymc", 22, [["a", 22]]],
    ["tmrt", 18, [["g", 18]]],
    [
      "krtc",
      38,
      [
        ["r", 25],
        ["o", 14],
      ],
    ],
    ["klrt", 38, [["c", 38]]],
  ] as const)("%s：可解析，%i 站全部對上，沒有未對應的元素", async (system, count, lines) => {
    const scope = await loadOsmScope(system);
    const { elements: real, manifest } = await readOsmSource(system);
    const { snapshot, summary } = normalizeOsm(real, scope, { manifest });
    expect(() => normalizedSnapshotSchema.parse(snapshot)).not.toThrow();
    expect(snapshot.stations).toHaveLength(count);
    expect(summary.unmappedOsm).toEqual([]);
    expect(scope.lines.map((l) => [l.id, l.stations.length])).toEqual(lines);
    expect(manifest.license).toContain("ODbL");
  });

  it("淡海輕軌於濱海沙崙分岔往淡水漁人碼頭（官網路線圖）", async () => {
    const scope = await loadOsmScope("ntdlrt");
    expect(scope.lines[0]?.variants).toEqual([
      {
        id: "wharf",
        stations: [
          "v01",
          "v02",
          "v03",
          "v04",
          "v05",
          "v06",
          "v07",
          "v08",
          "v09",
          "v28",
          "v27",
          "v26",
        ],
      },
    ]);
  });
});
