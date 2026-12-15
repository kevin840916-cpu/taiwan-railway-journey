// 路段線型（D-60）的瀏覽器端取得：地圖載入後才取得，不放進頁面 HTML（D-59）。
// 取得失敗時地圖維持直線示意。
// 這裡刻意不用 Zod：Zod 會被打包進地圖程式檔，延後地圖第一次繪製（NFR-01）。
// 檔案格式的完整驗證由單元測試以 railGeometrySchema 對實際檔案執行。
import type { SegmentGeometry } from "../schemas/rail-geometry";

export type { SegmentGeometry };

const isText = (v: unknown): v is string => typeof v === "string" && v.length > 0;

const isPosition = (v: unknown): boolean =>
  Array.isArray(v) &&
  v.length === 2 &&
  typeof v[0] === "number" &&
  typeof v[1] === "number" &&
  Math.abs(v[0]) <= 180 &&
  Math.abs(v[1]) <= 90;

function isSegment(v: unknown): v is SegmentGeometry {
  if (typeof v !== "object" || v === null) return false;
  const s = v as Record<string, unknown>;
  return (
    isText(s.system) &&
    isText(s.a) &&
    isText(s.b) &&
    Array.isArray(s.coordinates) &&
    s.coordinates.length >= 2 &&
    s.coordinates.every(isPosition)
  );
}

/** 檢查線型檔內容；格式不符回傳 null。 */
export function parseRailGeometry(json: unknown): SegmentGeometry[] | null {
  if (typeof json !== "object" || json === null) return null;
  const segments = (json as Record<string, unknown>).segments;
  if (!Array.isArray(segments) || !segments.every(isSegment)) return null;
  return segments;
}

/** 取得並檢查線型檔；網路錯誤、HTTP 錯誤或格式不符都回傳 null（呼叫端改用直線示意）。 */
export async function fetchRailGeometry(
  url: string,
  signal?: AbortSignal,
): Promise<SegmentGeometry[] | null> {
  try {
    const res = await fetch(url, { signal });
    if (!res.ok) return null;
    return parseRailGeometry(await res.json());
  } catch {
    return null;
  }
}
