// 系統種子檔（supabase/seed/system/*.json）的 Zod schema。
// 由網站資料層（src/data/rail/data-sources.ts）與種子腳本（scripts/db/seed-system.ts）共用。
// 本檔不可使用 "@/..." 路徑別名：種子腳本以 Node 直接執行。
import { z } from "zod";

export const confidenceSchema = z.enum(["A", "B", "C", "D"]);
export type Confidence = z.infer<typeof confidenceSchema>;

const codeSchema = z.string().regex(/^[a-z0-9-]+$/);
const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const httpsUrlSchema = z.url({ protocol: /^https$/ });

export const dataSourceSeedSchema = z.object({
  code: codeSchema,
  name: z.string().min(1),
  url: httpsUrlSchema.nullable(),
  license: z.string().min(1),
  licenseUrl: httpsUrlSchema.nullable(),
  attributionText: z.string().min(1).nullable(),
  defaultConfidence: confidenceSchema,
  accessNotes: z.string().min(1).nullable(),
  lastCheckedOn: isoDateSchema.nullable(),
  sortOrder: z.number().int(),
});
export type DataSourceSeed = z.infer<typeof dataSourceSeedSchema>;

export const dataSourcesFileSchema = z.object({
  dataSources: z
    .array(dataSourceSeedSchema)
    .min(1)
    .refine((list) => new Set(list.map((s) => s.code)).size === list.length, "資料來源 code 重複"),
});

export const systemTypeSchema = z.enum([
  "conventional",
  "high_speed",
  "forest",
  "tourist",
  "sugar",
  "metro",
  "light_rail",
  "heritage",
]);
export const stampStyleSchema = z.enum([
  "tra",
  "thsr",
  "forest",
  "tourist",
  "sugar",
  "metro",
  "light_rail",
  "heritage",
]);

export const operatorSeedSchema = z.object({
  code: z.string().regex(/^[A-Z0-9-]+$/),
  nameZh: z.string().min(1),
  websiteUrl: httpsUrlSchema.nullable(),
});

export const systemSeedSchema = z.object({
  code: codeSchema,
  nameZh: z.string().min(1),
  operator: z.string().regex(/^[A-Z0-9-]+$/),
  systemType: systemTypeSchema,
  stampStyle: stampStyleSchema,
  sortOrder: z.number().int(),
});

export const railwaySystemsFileSchema = z
  .object({
    operators: z.array(operatorSeedSchema).min(1),
    systems: z.array(systemSeedSchema).min(1),
  })
  .superRefine((file, ctx) => {
    const operatorCodes = new Set(file.operators.map((o) => o.code));
    if (operatorCodes.size !== file.operators.length) {
      ctx.addIssue({ code: "custom", message: "業者 code 重複" });
    }
    const systemCodes = new Set(file.systems.map((s) => s.code));
    if (systemCodes.size !== file.systems.length) {
      ctx.addIssue({ code: "custom", message: "系統 code 重複" });
    }
    for (const system of file.systems) {
      if (!operatorCodes.has(system.operator)) {
        ctx.addIssue({
          code: "custom",
          message: `系統 ${system.code} 的業者 ${system.operator} 不存在`,
        });
      }
    }
  });
