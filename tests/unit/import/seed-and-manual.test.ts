// 系統種子與人工考證格式：版控中的檔案必須通過驗證，且不含任何車站資料。
import { readFile } from "node:fs/promises";
import { parse as parseYaml } from "yaml";
import { describe, expect, it } from "vitest";
import { manualFileSchema } from "../../../scripts/import/manual.mts";
import { reviewDecisionsSchema } from "../../../scripts/import/review.mts";
import { dataSourcesFileSchema, railwaySystemsFileSchema } from "@/data/schemas/system-seed";

const readJson = async (p: string) => JSON.parse(await readFile(p, "utf8")) as unknown;

describe("系統種子", () => {
  it("資料來源：通過驗證，授權未確認者明確標示", async () => {
    const { dataSources } = dataSourcesFileSchema.parse(
      await readJson("supabase/seed/system/data-sources.json"),
    );
    const tdx = dataSources.find((s) => s.code === "tdx")!;
    expect(tdx.license).toMatch(/^未確認/);
    expect(tdx.attributionText).toBeNull();
    expect(dataSources.find((s) => s.code === "osm")?.license).toMatch(/ODbL/);
  });

  it("鐵道系統：D-25 暫定劃分 12 個系統，只含設定、不含車站資料", async () => {
    const raw = await readJson("supabase/seed/system/railway-systems.json");
    const file = railwaySystemsFileSchema.parse(raw);
    expect(file.systems.map((s) => s.code)).toEqual([
      "tra",
      "thsr",
      "afr",
      "trtc",
      "ntmc",
      "ntdlrt",
      "ntalrt",
      "tymc",
      "tmrt",
      "krtc",
      "klrt",
      "sugar",
    ]);
    expect(Object.keys(raw as object).sort()).toEqual(["$comment", "operators", "systems"]);
  });

  it("系統的業者必須存在", () => {
    expect(() =>
      railwaySystemsFileSchema.parse({
        operators: [{ code: "A", nameZh: "甲", websiteUrl: null }],
        systems: [
          {
            code: "x",
            nameZh: "x",
            operator: "B",
            systemType: "metro",
            stampStyle: "metro",
            sortOrder: 1,
          },
        ],
      }),
    ).toThrow(/不存在/);
  });
});

describe("人工考證範本", () => {
  it("範本可解析且沒有任何資料列", async () => {
    const file = manualFileSchema.parse(
      parseYaml(await readFile("data/manual/_template.yaml", "utf8")),
    );
    expect(file).toMatchObject({ stations: [], lines: [], lineStations: [], distances: [] });
  });

  it("每筆車站必須有來源說明，可信度只能是 C 或 D，位置不明須明寫 null", () => {
    const station = {
      externalId: "x-1",
      nameZh: "虛構",
      position: null,
      confidence: "C",
      sourceNote: "虛構來源說明",
    };
    expect(manualFileSchema.parse({ system: "sugar", stations: [station] }).stations).toHaveLength(
      1,
    );
    expect(() =>
      manualFileSchema.parse({ system: "sugar", stations: [{ ...station, confidence: "A" }] }),
    ).toThrow();
    expect(() =>
      manualFileSchema.parse({ system: "sugar", stations: [{ ...station, sourceNote: "" }] }),
    ).toThrow();
    const withoutPosition: Partial<typeof station> = { ...station };
    delete withoutPosition.position;
    expect(() =>
      manualFileSchema.parse({ system: "sugar", stations: [withoutPosition] }),
    ).toThrow();
  });
});

describe("合併審核檔格式", () => {
  it("空白審核檔使用預設值", () => {
    expect(reviewDecisionsSchema.parse({ system: "trtc" })).toEqual({
      system: "trtc",
      merge: [],
      keepSeparate: [],
    });
  });
});
