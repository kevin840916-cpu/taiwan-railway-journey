// 轉乘群組候選（D-55）：站名比對、候選分組、審核檔保留使用者決定。
import { describe, expect, it } from "vitest";
import {
  buildGroupCandidates,
  namesMatch,
  normalizeStationName,
  parseGroupsReview,
  renderGroupsReview,
  type StationPoint,
} from "../../../scripts/import/groups.mts";

const pt = (
  code: string,
  nameZh: string,
  systemCode: string,
  lon: number,
  lat: number,
  systemSort = 1,
): StationPoint => ({
  code,
  nameZh,
  systemCode,
  systemName: `${systemCode} 系統`,
  systemSort,
  lon,
  lat,
});

describe("站名正規化", () => {
  it.each([
    ["臺北", "台北"],
    ["高雄車站", "高雄"],
    ["橋頭火車站", "橋頭"],
    ["高鐵臺中站", "高鐵台中"],
    ["站前（北站）", "站前"],
    ["站", "站"],
  ])("%s → %s", (input, expected) => expect(normalizeStationName(input)).toBe(expected));

  it("包含關係也視為相符", () => {
    expect(namesMatch("高鐵桃園", "桃園")).toBe(true);
    expect(namesMatch("臺北", "台北車站")).toBe(true);
    expect(namesMatch("龍山寺", "萬華")).toBe(false);
  });
});

describe("候選分組", () => {
  // 虛構座標：0.001 度經度在北緯 24 度約 102 公尺
  const points = [
    pt("x-1", "甲", "x", 121.0, 24.0, 1),
    pt("y-1", "甲站", "y", 121.001, 24.0, 2),
    pt("y-2", "乙", "y", 121.0045, 24.0, 2), // 距 y-1 約 357 公尺、距 x-1 約 459 公尺
    pt("x-2", "丙", "x", 121.1, 24.0, 1),
    pt("z-1", "丁", "z", 121.2, 24.0, 3),
  ];

  it("不同系統 500 公尺內相連；同系統不相連；孤立站不成組", () => {
    const groups = buildGroupCandidates(points);
    expect(groups).toHaveLength(1);
    expect(groups[0].code).toBe("grp-x-1");
    expect(groups[0].members.map((m) => m.code)).toEqual(["x-1", "y-1", "y-2"]);
    expect(groups[0].nameMatch).toBe(false);
  });

  it("名稱全部相符時標示相符", () => {
    const groups = buildGroupCandidates(points.slice(0, 2));
    expect(groups[0]).toMatchObject({ nameZh: "甲", nameMatch: true });
  });

  it("門檻可調整", () => {
    expect(buildGroupCandidates(points, 50)).toHaveLength(0);
  });
});

describe("審核檔", () => {
  const candidates = buildGroupCandidates([
    pt("x-1", "甲", "x", 121.0, 24.0),
    pt("y-1", "甲", "y", 121.001, 24.0, 2),
  ]);

  it("產生的檔案可讀回，預設 pending", () => {
    const { text, added } = renderGroupsReview(candidates, null);
    expect(added).toBe(1);
    const review = parseGroupsReview(text);
    expect(review.groups).toEqual([
      { code: "grp-x-1", nameZh: "甲", decision: "pending", members: ["x-1", "y-1"] },
    ]);
  });

  it("重跑保留使用者的決定與成員調整，並列出已不在候選中的群組", () => {
    const edited = [
      "groups:",
      "  - code: grp-x-1",
      "    nameZh: 甲站群組",
      "    decision: accept",
      "    members: [x-1, y-1]",
      "  - code: grp-old",
      "    nameZh: 舊",
      "    decision: reject",
      "    members: [a, b]",
    ].join("\n");
    const out = renderGroupsReview(candidates, edited);
    expect(out).toMatchObject({ added: 0, kept: 2, stale: ["grp-old"] });
    expect(parseGroupsReview(out.text).groups[0]).toMatchObject({
      nameZh: "甲站群組",
      decision: "accept",
    });
  });

  it("同一站在兩個接受的群組中會被拒絕", () => {
    const text = [
      "groups:",
      "  - { code: g-a, nameZh: A, decision: accept, members: [s-1, s-2] }",
      "  - { code: g-b, nameZh: B, decision: accept, members: [s-2, s-3] }",
    ].join("\n");
    expect(() => parseGroupsReview(text)).toThrow(/同時在群組/);
  });

  it("接受的群組少於 2 站會被拒絕", () => {
    expect(() =>
      parseGroupsReview("groups:\n  - { code: g-a, nameZh: A, decision: accept, members: [s-1] }"),
    ).toThrow(/至少要有 2 座/);
  });
});
