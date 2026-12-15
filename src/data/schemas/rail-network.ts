// 鐵道主資料靜態匯出檔（src/data/rail/generated/rail-network.json）的 Zod schema（D-53）。
// 本檔不可使用 "@/..." 路徑別名：匯出腳本的測試以 Node 直接 import。
import { z } from "zod";
import { confidenceSchema } from "./system-seed";

const codeSchema = z.string().regex(/^[a-z0-9-]+$/);
const lon = z.number().min(-180).max(180);
const lat = z.number().min(-90).max(90);

export const systemTypeSchema = z.enum([
  "conventional",
  "high_speed",
  "forest",
  "metro",
  "light_rail",
  "sugar",
  "tourist",
  "heritage",
]);

export const railNetworkSchema = z.object({
  operators: z.array(
    z.object({
      code: z.string().min(1),
      nameZh: z.string().min(1),
      nameEn: z.string().nullable(),
      websiteUrl: z.string().nullable(),
    }),
  ),
  systems: z.array(
    z.object({
      code: codeSchema,
      operator: z.string().min(1),
      nameZh: z.string().min(1),
      nameEn: z.string().nullable(),
      type: systemTypeSchema,
      stampStyle: z.string().min(1),
      historicalOnly: z.boolean(),
      sortOrder: z.number().int(),
    }),
  ),
  lines: z.array(
    z.object({
      system: codeSchema,
      code: codeSchema,
      nameZh: z.string().min(1),
      nameEn: z.string().nullable(),
      color: z.string().nullable(),
      kind: z.string().min(1),
      isLoop: z.boolean(),
      status: z.string().min(1),
      sortOrder: z.number().int(),
      variants: z.array(
        z.object({
          id: z.string().min(1),
          stations: z.array(codeSchema).min(1),
          km: z.array(z.number().nullable()).optional(),
        }),
      ),
    }),
  ),
  stations: z.array(
    z.object({
      code: codeSchema,
      system: codeSchema,
      nameZh: z.string().min(1),
      nameEn: z.string().nullable(),
      status: z.enum(["planned", "operating", "suspended", "closed"]),
      confidence: confidenceSchema,
      group: codeSchema.nullable(),
      sources: z.array(z.string()),
      sites: z.array(
        z.object({
          key: z.string().regex(/^[a-z0-9_-]+$/),
          role: z.string().min(1),
          label: z.string().nullable(),
          precision: z.string().min(1),
          address: z.string().nullable(),
          preservation: z.string().min(1),
          access: z.string().min(1),
          confidence: confidenceSchema,
          lon: lon.nullable(),
          lat: lat.nullable(),
        }),
      ),
      aliases: z
        .array(
          z.object({
            name: z.string().min(1),
            type: z.enum(["former_name", "alternate", "romanization", "abbreviation"]),
          }),
        )
        .optional(),
    }),
  ),
  groups: z.array(
    z.object({
      code: codeSchema,
      nameZh: z.string().min(1),
      nameEn: z.string().nullable(),
      lon: lon.nullable(),
      lat: lat.nullable(),
      stations: z.array(codeSchema).min(2),
    }),
  ),
  segments: z.array(
    z.object({
      system: codeSchema,
      a: codeSchema,
      b: codeSchema,
      lengthM: z.number().int().nullable(),
      lengthSource: z.string().nullable(),
    }),
  ),
});

export type RailNetworkData = z.infer<typeof railNetworkSchema>;
