// 人工考證資料（糖業鐵道、歷史車站、觀光鐵道）的 YAML 格式與驗證。
// 範本：data/manual/_template.yaml。每筆車站都必須註明可信度與來源說明（DATA_SOURCES §4）。
// 轉成與 TDX 相同的正規化快照後，走同一套冪等匯入（apply.mts）。
import { readFile } from "node:fs/promises";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import {
  confidenceSchema,
  normalizedDistanceSchema,
  normalizedLineSchema,
  normalizedLineStationSchema,
  positionSchema,
  type NormalizedSnapshotInput,
} from "./model.mts";

export const manualStationSchema = z.object({
  externalId: z.string().regex(/^[a-z0-9-]+$/, "人工考證代碼只用小寫英數與連字號"),
  nameZh: z.string().trim().min(1),
  nameEn: z.string().trim().min(1).nullable().default(null),
  address: z.string().trim().min(1).nullable().default(null),
  /** 位置不明請填 null（不得推測座標） */
  position: positionSchema.nullable(),
  /** 人工考證至少為 C；只有單一非權威來源者為 D */
  confidence: confidenceSchema.refine((c) => c === "C" || c === "D", "人工考證可信度只能是 C 或 D"),
  sourceNote: z.string().trim().min(5, "請寫明可引用的來源（網址、文獻、文資案號…）"),
});

export const manualFileSchema = z.object({
  system: z.string().regex(/^[a-z0-9-]+$/),
  stations: z.array(manualStationSchema).default([]),
  lines: z.array(normalizedLineSchema).default([]),
  lineStations: z.array(normalizedLineStationSchema).default([]),
  distances: z.array(normalizedDistanceSchema).default([]),
});
export type ManualFile = z.infer<typeof manualFileSchema>;

export function manualToSnapshot(file: ManualFile, sourceFile: string): NormalizedSnapshotInput {
  return {
    sourceCode: "manual",
    systemCode: file.system,
    sourceMeta: { file: sourceFile },
    stations: file.stations,
    lines: file.lines,
    lineStations: file.lineStations,
    distances: file.distances,
  };
}

export async function loadManualFile(path: string): Promise<NormalizedSnapshotInput> {
  const file = manualFileSchema.parse(parseYaml(await readFile(path, "utf8")));
  return manualToSnapshot(file, path);
}
