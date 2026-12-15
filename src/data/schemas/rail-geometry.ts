// 路段線型靜態檔（public/data/rail-geometry-<sha8>.json，D-60）的 Zod schema。
// 本檔不可使用 "@/..." 路徑別名：匯出腳本的測試以 Node 直接 import。
import { z } from "zod";

const position = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);

export const railGeometrySchema = z.object({
  license: z.string(),
  attribution: z.string(),
  segments: z.array(
    z.object({
      system: z.string().min(1),
      a: z.string().min(1),
      b: z.string().min(1),
      coordinates: z.array(position).min(2),
    }),
  ),
});

export type RailGeometryData = z.infer<typeof railGeometrySchema>;
export type SegmentGeometry = RailGeometryData["segments"][number];
