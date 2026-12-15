// 附近車站（UI_SPEC §1、BR-04）：在瀏覽器端以使用者按下按鈕時取得的一次定位計算，座標不送出（D-56）。

export type Point = { lon: number; lat: number };

/** 兩點的大圓距離（公尺，球面近似；車站查找用途誤差可忽略）。 */
export function distanceMeters(a: Point, b: Point): number {
  const R = 6371008.8;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export type NearbyResult<T> = { item: T; distanceM: number };

/** 半徑內的項目，由近到遠；沒有座標的項目略過。 */
export function nearby<T>(
  origin: Point,
  items: readonly T[],
  position: (item: T) => Point | null,
  { radiusM = 3000, limit = 20 }: { radiusM?: number; limit?: number } = {},
): NearbyResult<T>[] {
  const out: NearbyResult<T>[] = [];
  for (const item of items) {
    const p = position(item);
    if (!p) continue;
    const d = distanceMeters(origin, p);
    if (d <= radiusM) out.push({ item, distanceM: Math.round(d) });
  }
  return out.sort((a, b) => a.distanceM - b.distanceM).slice(0, limit);
}

/** 850 → 「850 公尺」；1234 → 「1.2 公里」 */
export function formatDistance(m: number): string {
  return m < 1000 ? `${Math.round(m)} 公尺` : `${(m / 1000).toFixed(1)} 公里`;
}
