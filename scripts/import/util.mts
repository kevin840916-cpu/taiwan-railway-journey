// 匯入程序的純函式工具（無資料庫依賴，可單元測試）。
import { createHash } from "node:crypto";
import type { Confidence, Position } from "./model.mts";

/** 鍵排序後的 JSON，確保同內容產生同字串（冪等判斷依據）。 */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(",")}}`;
}

export function sha256(value: unknown): string {
  return createHash("sha256").update(stableStringify(value)).digest("hex");
}

/** 外部代碼 → 可用於 code 的片段（小寫英數與連字號）。 */
export function slugify(externalId: string): string {
  const slug = externalId
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug.length > 0 ? slug : `x${sha256(externalId).slice(0, 8)}`;
}

/** 兩點大圓距離（公尺）。 */
export function distanceMeters(a: Position, b: Position): number {
  const R = 6_371_008.8;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

const CONFIDENCE_RANK: Record<Confidence, number> = { A: 0, B: 1, C: 2, D: 3 };

/** 來源可信度是否低於既有資料（低可信度來源不得自動覆寫高可信度資料）。 */
export function isLowerConfidence(source: Confidence, existing: Confidence): boolean {
  return CONFIDENCE_RANK[source] > CONFIDENCE_RANK[existing];
}

/** 無方向路段的外部鍵：兩端外部代碼排序後以 ~ 連接。 */
export function segmentExternalId(a: string, b: string): string {
  return a < b ? `${a}~${b}` : `${b}~${a}`;
}

/** 官方累積里程差推算站間距離（公尺）；任一缺值或差值不為正時回傳 null。 */
export function lengthFromKmMarkers(a: number | null, b: number | null): number | null {
  if (a === null || b === null) return null;
  const meters = Math.round(Math.abs(b - a) * 1000);
  return meters > 0 ? meters : null;
}
