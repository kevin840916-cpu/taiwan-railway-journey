// BR-22：同系統同名車站只列候選，不自動合併。
import { describe, expect, it } from "vitest";
import { normalizedSnapshotSchema } from "../../../scripts/import/model.mts";
import {
  emptyDecisions,
  findMergeCandidates,
  groupStations,
  reviewDecisionsSchema,
} from "../../../scripts/import/review.mts";
import {
  fictionalSnapshot,
  MERGE_A03_B02,
  TEST_SYSTEM,
} from "../../fixtures/fictional-network.mts";

const snap = normalizedSnapshotSchema.parse(fictionalSnapshot());

describe("findMergeCandidates", () => {
  it("同名車站列為未審核候選，附最大距離", () => {
    const [c, ...rest] = findMergeCandidates(snap, emptyDecisions(TEST_SYSTEM));
    expect(rest).toEqual([]);
    expect(c).toMatchObject({ nameZh: "虛構轉乘站", externalIds: ["A03", "B02"], resolved: false });
    expect(c.maxDistanceM).toBeGreaterThan(0);
    expect(c.maxDistanceM).toBeLessThan(50);
  });

  it("合併或維持分開都算已審核", () => {
    expect(findMergeCandidates(snap, reviewDecisionsSchema.parse(MERGE_A03_B02))[0].resolved).toBe(
      true,
    );
    const separate = reviewDecisionsSchema.parse({
      system: TEST_SYSTEM,
      keepSeparate: [["B02", "A03"]],
    });
    expect(findMergeCandidates(snap, separate)[0].resolved).toBe(true);
  });

  it("站名結尾的「站」字與空白不影響比對", () => {
    const s = normalizedSnapshotSchema.parse({
      sourceCode: "x",
      systemCode: "x",
      stations: [
        { externalId: "1", nameZh: "某某" },
        { externalId: "2", nameZh: "某 某站" },
      ],
    });
    expect(findMergeCandidates(s, emptyDecisions("x"))).toHaveLength(1);
  });
});

describe("groupStations", () => {
  it("合併組的第一個代碼為主要代碼", () => {
    const map = groupStations(snap, reviewDecisionsSchema.parse(MERGE_A03_B02));
    expect(map.get("B02")).toBe("A03");
    expect(map.get("A03")).toBe("A03");
    expect(map.get("A01")).toBe("A01");
  });

  it("審核檔引用不存在的代碼時報錯", () => {
    const bad = reviewDecisionsSchema.parse({ system: TEST_SYSTEM, merge: [["A03", "Z99"]] });
    expect(() => groupStations(snap, bad)).toThrow(/Z99/);
  });

  it("同一代碼不可出現在兩個合併組", () => {
    expect(() =>
      reviewDecisionsSchema.parse({
        system: TEST_SYSTEM,
        merge: [
          ["A03", "B02"],
          ["B02", "A01"],
        ],
      }),
    ).toThrow(/多個合併組/);
  });
});
