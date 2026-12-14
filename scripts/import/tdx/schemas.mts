// TDX 回應結構（依 Phase 0 下載的官方 Swagger／OAS 規格撰寫，docs/DATA_SOURCES.md §7）。
// ⚠️ 尚未以真實 API 回應驗證（需 TDX 金鑰，Phase 2B）。只驗證匯入需要的欄位，其他欄位保留（passthrough）。
import { z } from "zod";

const name = z.looseObject({
  Zh_tw: z.string().nullish(),
  En: z.string().nullish(),
});

const position = z.looseObject({
  PositionLon: z.number().nullish(),
  PositionLat: z.number().nullish(),
});

export const tdxStationSchema = z.looseObject({
  StationUID: z.string().optional(),
  StationID: z.string().min(1),
  StationName: name,
  StationPosition: position.nullish(),
  StationAddress: z.string().nullish(),
});
export type TdxStation = z.infer<typeof tdxStationSchema>;

export const tdxLineSchema = z.looseObject({
  LineID: z.string().min(1),
  LineNo: z.string().nullish(),
  LineName: name.nullish(),
  LineColor: z.string().nullish(),
  IsBranch: z.boolean().nullish(),
});
export type TdxLine = z.infer<typeof tdxLineSchema>;

export const tdxStationOfLineSchema = z.looseObject({
  LineID: z.string().min(1),
  LineNo: z.string().nullish(),
  Stations: z.array(
    z.looseObject({
      Sequence: z.number().int(),
      StationID: z.string().min(1),
      StationName: name.nullish(),
      CumulativeDistance: z.number().nullish(),
    }),
  ),
});
export type TdxStationOfLine = z.infer<typeof tdxStationOfLineSchema>;

/** v2 /Rail/S2SDistance/{RailSystem} */
export const tdxS2SDistanceSchema = z.looseObject({
  LineID: z.string().nullish(),
  Stations: z
    .array(
      z.looseObject({
        Sequence: z.number().int().nullish(),
        Distance: z.number().nullish(),
        From: z.looseObject({ StationID: z.string().min(1) }),
        To: z.looseObject({ StationID: z.string().min(1) }),
      }),
    )
    .nullish(),
});
export type TdxS2SDistance = z.infer<typeof tdxS2SDistanceSchema>;

/** v3 端點以物件包裝陣列（例如 { Stations: [...] }）；v2 端點直接回傳陣列。 */
export function unwrap<T extends z.ZodType>(
  schema: T,
  payload: unknown,
  v3Key: string,
): z.infer<T>[] {
  const list = Array.isArray(payload)
    ? payload
    : z.looseObject({ [v3Key]: z.array(z.unknown()) }).parse(payload)[v3Key];
  return z.array(schema).parse(list);
}
