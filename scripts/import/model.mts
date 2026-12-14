// 匯入程序的「正規化快照」格式：各來源轉接器（TDX、人工考證…）都先轉成這個格式，
// 再交給 apply.mts 以冪等方式寫入 rail／ops。規格見 docs/DATA_SOURCES.md §5、docs/DATABASE.md §5.5。
import { z } from "zod";

/** 臺灣（含金門、馬祖、澎湖）的寬鬆經緯度範圍，用來攔截 0,0 或經緯度顛倒等明顯錯誤。 */
export const TAIWAN_BOUNDS = { minLon: 118, maxLon: 123, minLat: 21, maxLat: 27 } as const;

export const confidenceSchema = z.enum(["A", "B", "C", "D"]);
export type Confidence = z.infer<typeof confidenceSchema>;

const externalIdSchema = z.string().trim().min(1).max(100);
const variantSchema = z
  .string()
  .regex(/^[a-z0-9-]+$/)
  .default("main");

export const positionSchema = z.object({
  lon: z.number().finite(),
  lat: z.number().finite(),
});
export type Position = z.infer<typeof positionSchema>;

export const normalizedStationSchema = z.object({
  externalId: externalIdSchema,
  nameZh: z.string().trim().min(1),
  nameEn: z.string().trim().min(1).nullable().default(null),
  address: z.string().trim().min(1).nullable().default(null),
  position: positionSchema.nullable().default(null),
  /** 未指定時使用資料來源的預設可信度 */
  confidence: confidenceSchema.nullable().default(null),
  sourceNote: z.string().trim().min(1).nullable().default(null),
});
export type NormalizedStation = z.infer<typeof normalizedStationSchema>;

export const normalizedLineSchema = z.object({
  externalId: externalIdSchema,
  nameZh: z.string().trim().min(1).nullable().default(null),
  nameEn: z.string().trim().min(1).nullable().default(null),
  /** #RRGGBB，大寫 */
  color: z
    .string()
    .regex(/^#[0-9A-F]{6}$/)
    .nullable()
    .default(null),
  lineKind: z.enum(["main", "branch", "loop", "tourist"]).nullable().default(null),
  isLoop: z.boolean().default(false),
});
export type NormalizedLine = z.infer<typeof normalizedLineSchema>;

export const normalizedLineStationSchema = z.object({
  lineExternalId: externalIdSchema,
  variant: variantSchema,
  seq: z.number().int().min(0),
  stationExternalId: externalIdSchema,
  /** 來源的累積里程（公里），用於推算站間距離 */
  kmMarker: z.number().finite().min(0).nullable().default(null),
});
export type NormalizedLineStation = z.infer<typeof normalizedLineStationSchema>;

export const normalizedDistanceSchema = z.object({
  fromStationExternalId: externalIdSchema,
  toStationExternalId: externalIdSchema,
  /** 官方站間距離（公里） */
  km: z.number().finite().positive(),
});
export type NormalizedDistance = z.infer<typeof normalizedDistanceSchema>;

export const normalizedSnapshotSchema = z
  .object({
    sourceCode: z.string().regex(/^[a-z0-9-]+$/),
    systemCode: z.string().regex(/^[a-z0-9-]+$/),
    /** 來源資料的更新時間等描述（寫入 import_runs.params，不影響冪等判斷） */
    sourceMeta: z.record(z.string(), z.unknown()).default({}),
    stations: z.array(normalizedStationSchema),
    lines: z.array(normalizedLineSchema).default([]),
    lineStations: z.array(normalizedLineStationSchema).default([]),
    distances: z.array(normalizedDistanceSchema).default([]),
  })
  .superRefine((snap, ctx) => {
    const stationIds = new Set<string>();
    for (const s of snap.stations) {
      if (stationIds.has(s.externalId)) {
        ctx.addIssue({ code: "custom", message: `車站外部代碼重複：${s.externalId}` });
      }
      stationIds.add(s.externalId);
    }
    const lineIds = new Set<string>();
    for (const l of snap.lines) {
      if (lineIds.has(l.externalId)) {
        ctx.addIssue({ code: "custom", message: `路線外部代碼重複：${l.externalId}` });
      }
      lineIds.add(l.externalId);
    }
    const seqKeys = new Set<string>();
    for (const ls of snap.lineStations) {
      if (!lineIds.has(ls.lineExternalId)) {
        ctx.addIssue({ code: "custom", message: `站序參照不存在的路線：${ls.lineExternalId}` });
      }
      if (!stationIds.has(ls.stationExternalId)) {
        ctx.addIssue({
          code: "custom",
          message: `站序參照不存在的車站：${ls.stationExternalId}（路線 ${ls.lineExternalId}）`,
        });
      }
      const key = `${ls.lineExternalId}|${ls.variant}|${ls.seq}`;
      if (seqKeys.has(key)) {
        ctx.addIssue({ code: "custom", message: `站序重複：${key}` });
      }
      seqKeys.add(key);
    }
    for (const d of snap.distances) {
      for (const id of [d.fromStationExternalId, d.toStationExternalId]) {
        if (!stationIds.has(id)) {
          ctx.addIssue({ code: "custom", message: `站間距離參照不存在的車站：${id}` });
        }
      }
    }
  });
export type NormalizedSnapshot = z.infer<typeof normalizedSnapshotSchema>;
export type NormalizedSnapshotInput = z.input<typeof normalizedSnapshotSchema>;

export function isWithinTaiwan(p: Position): boolean {
  return (
    p.lon >= TAIWAN_BOUNDS.minLon &&
    p.lon <= TAIWAN_BOUNDS.maxLon &&
    p.lat >= TAIWAN_BOUNDS.minLat &&
    p.lat <= TAIWAN_BOUNDS.maxLat
  );
}
