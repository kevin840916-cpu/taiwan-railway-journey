// data.gov.tw 臺鐵轉接器：以「依 2026-12-15 實際下載檔案結構撰寫的虛構資料」測試正規化。
// 站碼、站名、座標、里程皆為虛構，不代表任何真實車站。
import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import {
  normalizeTra,
  parseTraGps,
  renderTraAppendix,
  traScopeSchema,
  type TraScope,
} from "../../../scripts/import/datagov/tra.mts";
import { normalizedSnapshotSchema } from "../../../scripts/import/model.mts";

const stations = [
  {
    stationCode: "9001",
    stationName: "虛構甲",
    stationEName: "Fict A",
    stationAddrTw: "虛構路 1 號",
    gps: "24.10000 121.10000",
  },
  { stationCode: "9002", stationName: "虛構乙", stationEName: "", gps: "24.10500 121.11000" },
  { stationCode: "9003", stationName: "虛構丙", gps: "24.11000 121.12000" },
  { stationCode: "9004", stationName: "虛構丙-票務", gps: "24.11000 121.12000" },
  { stationCode: "9005", stationName: "虛構基地", gps: "24.20000 121.20000" },
  { stationCode: "9006", stationName: "虛構孤站", gps: "壞掉的座標" },
];

const mileage = [
  { lineName: "虛構幹線", fkSta: "9003", staMil: "3.5" },
  { lineName: "虛構幹線", fkSta: "9001", staMil: "0" },
  { lineName: "虛構幹線", fkSta: "8999", staMil: "1.2" }, // 車站資料查不到
  { lineName: "虛構幹線", fkSta: "9002", staMil: "2" },
  { lineName: "虛構幹線", fkSta: "9004", staMil: "3.5" }, // 與 9003 同里程，由範圍檔排除
  { lineName: "虛構支線", fkSta: "9002", staMil: "0" },
  { lineName: "虛構支線", fkSta: "9003", staMil: "1.5" },
  { lineName: "虛構側線", fkSta: "9003", staMil: "0" },
  { lineName: "虛構側線", fkSta: "9005", staMil: "0.8" },
];

const scope: TraScope = traScopeSchema.parse({
  system: "tra",
  lines: [
    { source: "虛構幹線", id: "fict-main", kind: "main" },
    { source: "虛構支線", id: "fict-branch", kind: "branch" },
  ],
  excludedLines: [{ source: "虛構側線", reason: "非客運路線" }],
  excludedStations: [{ code: "9004", reason: "票務代碼" }],
});

describe("parseTraGps", () => {
  it("「緯度 經度」轉成 lon／lat", () => {
    expect(parseTraGps("25.13191 121.73837")).toEqual({ lon: 121.73837, lat: 25.13191 });
  });
  it("格式不符回傳 null", () => {
    expect(parseTraGps("")).toBeNull();
    expect(parseTraGps(undefined)).toBeNull();
    expect(parseTraGps("25.1")).toBeNull();
    expect(parseTraGps("a b")).toBeNull();
  });
});

describe("normalizeTra", () => {
  const { snapshot, issues, summary } = normalizeTra({ stations, mileage }, scope);
  const parsed = normalizedSnapshotSchema.parse(snapshot);

  it("產出的快照通過正規化格式驗證，來源為 data-gov-tw、系統為 tra", () => {
    expect(parsed.sourceCode).toBe("data-gov-tw");
    expect(parsed.systemCode).toBe("tra");
  });

  it("站序依累積里程排序，查不到的站碼與排除的站碼不進站序", () => {
    const main = parsed.lineStations.filter((l) => l.lineExternalId === "fict-main");
    expect(main.map((l) => [l.seq, l.stationExternalId, l.kmMarker])).toEqual([
      [0, "9001", 0],
      [1, "9002", 2],
      [2, "9003", 3.5],
    ]);
  });

  it("只匯入出現在收錄路線上的車站；座標、英文名、地址照來源", () => {
    expect(parsed.stations.map((s) => s.externalId).sort()).toEqual(["9001", "9002", "9003"]);
    const a = parsed.stations.find((s) => s.externalId === "9001");
    expect(a).toMatchObject({
      nameZh: "虛構甲",
      nameEn: "Fict A",
      address: "虛構路 1 號",
      position: { lon: 121.1, lat: 24.1 },
    });
    expect(parsed.stations.find((s) => s.externalId === "9002")?.nameEn).toBeNull();
  });

  it("路線名稱取自來源，代碼與類型取自範圍檔，不自創英文名", () => {
    expect(parsed.lines).toEqual([
      expect.objectContaining({
        externalId: "fict-main",
        nameZh: "虛構幹線",
        nameEn: null,
        lineKind: "main",
      }),
      expect.objectContaining({
        externalId: "fict-branch",
        nameZh: "虛構支線",
        nameEn: null,
        lineKind: "branch",
      }),
    ]);
  });

  it("摘要列出查不到的站碼、只在排除路線上的車站、排除的站碼與路線", () => {
    expect(summary.unknownCodesByLine).toEqual({ 虛構幹線: ["8999"] });
    expect(summary.stationsOnlyOnExcludedLines).toEqual([
      { code: "9005", name: "虛構基地", lines: ["虛構側線"] },
    ]);
    expect(summary.excludedStations).toEqual([
      { code: "9004", name: "虛構丙-票務", reason: "票務代碼" },
    ]);
    expect(summary.excludedLines).toEqual([
      { source: "虛構側線", reason: "非客運路線", stationCount: 2 },
    ]);
  });

  it("不在任何里程資料的車站列為問題，不默默丟掉", () => {
    expect(issues.some((i) => i.includes("9006"))).toBe(true);
    expect(issues.some((i) => i.includes("1 個站碼在車站資料查不到"))).toBe(true);
  });

  it("附錄列出排除與查不到的項目", () => {
    const md = renderTraAppendix(summary);
    expect(md).toContain("虛構側線");
    expect(md).toContain("8999");
    expect(md).toContain("虛構基地");
  });
});

describe("normalizeTra 的防呆", () => {
  it("里程資料出現範圍檔沒有的路線時停下", () => {
    expect(() =>
      normalizeTra(
        { stations, mileage: [...mileage, { lineName: "新路線", fkSta: "9001", staMil: "0" }] },
        scope,
      ),
    ).toThrow(/新路線/);
  });

  it("同一路線兩站里程相同、又沒有排除其中一站時停下（無法決定站序）", () => {
    const noExclusion = traScopeSchema.parse({ ...scope, excludedStations: [] });
    expect(() => normalizeTra({ stations, mileage }, noExclusion)).toThrow(/里程相同/);
  });

  it("範圍檔的路線重複或 id 重複時拒絕", () => {
    expect(() =>
      traScopeSchema.parse({ ...scope, excludedLines: [{ source: "虛構幹線", reason: "重複" }] }),
    ).toThrow(/重複/);
    expect(() =>
      traScopeSchema.parse({
        ...scope,
        lines: [...scope.lines, { source: "另一條", id: "fict-main", kind: "branch" }],
      }),
    ).toThrow(/重複/);
  });
});

describe("data/review/tra-scope.yaml", () => {
  it("版控中的收錄範圍檔格式正確", async () => {
    const parsed = traScopeSchema.parse(
      parseYaml(await readFile("data/review/tra-scope.yaml", "utf8")),
    );
    expect(parsed.system).toBe("tra");
    expect(parsed.lines.length).toBeGreaterThan(0);
  });
});
