// 路線累計里程（BR-12、BR-13）：官方累計里程優先；沒有官方里程的路線，以路段長度累加，
// 其中依 OSM 線型計算的長度屬於估算（D-60），畫面必須標示。純函式。

export type SegmentLength = {
  a: string;
  b: string;
  lengthM: number | null;
  lengthSource: string | null;
};

export type SegmentLengthLookup = (
  a: string,
  b: string,
) => { lengthM: number; source: string } | null;

/** 以兩站（不分方向）查路段長度；沒有長度的路段回傳 null */
export function segmentLengthLookup(segments: readonly SegmentLength[]): SegmentLengthLookup {
  const index = new Map<string, { lengthM: number; source: string }>();
  for (const s of segments) {
    if (s.lengthM === null || s.lengthSource === null || s.lengthSource === "none") continue;
    const v = { lengthM: s.lengthM, source: s.lengthSource };
    index.set(`${s.a}|${s.b}`, v);
    index.set(`${s.b}|${s.a}`, v);
  }
  return (a, b) => index.get(`${a}|${b}`) ?? null;
}

export type VariantKm = {
  /** 各站累計里程（公里），與 stations 對齊；無法計算的站為 null */
  km: (number | null)[];
  /** 是否包含估算值（沒有官方累計里程、改用路段長度累加，且至少一段為線型估算） */
  estimated: boolean;
};

/**
 * 某個站序的累計里程。
 * - 有官方累計里程（km 陣列有值）時直接使用，不混入估算。
 * - 否則從第一站起以路段長度累加；遇到沒有長度的路段，之後各站都是 null（不跳過、不猜測）。
 */
export function variantKm(
  variant: { stations: readonly string[]; km?: readonly (number | null)[] },
  lengthOf: SegmentLengthLookup,
): VariantKm {
  if (variant.km?.some((k) => k !== null)) return { km: [...variant.km], estimated: false };
  const km: (number | null)[] = variant.stations.length ? [0] : [];
  let total: number | null = 0;
  let estimated = false;
  for (let i = 1; i < variant.stations.length; i++) {
    const seg = lengthOf(variant.stations[i - 1], variant.stations[i]);
    if (total === null || !seg) total = null;
    else {
      total += seg.lengthM;
      if (seg.source !== "official") estimated = true;
    }
    km.push(total === null ? null : total / 1000);
  }
  // 全部路段都缺長度時，起點的 0 也沒有意義
  if (km.slice(1).every((k) => k === null)) return { km: km.map(() => null), estimated: false };
  return { km, estimated };
}

/** 路線全長（公里）：主線累計；環狀線加上回到起點的路段。無法完整計算時回傳 null。 */
export function lineLengthKm(
  line: { isLoop: boolean; variants: { id: string; stations: readonly string[] }[] },
  main: VariantKm,
  lengthOf: SegmentLengthLookup,
): number | null {
  const v = line.variants.find((x) => x.id === "main") ?? line.variants[0];
  const last = main.km.at(-1);
  if (!v || last == null) return null;
  if (!line.isLoop || v.stations.length < 3) return last;
  const back = lengthOf(v.stations[v.stations.length - 1], v.stations[0]);
  return back ? last + back.lengthM / 1000 : null;
}
