// TDX 原始回應 → 正規化快照。不補值、不猜測：缺的欄位留空並列入 issues。
import type { NormalizedSnapshotInput } from "../model.mts";
import { slugify } from "../util.mts";
import {
  tdxLineSchema,
  tdxS2SDistanceSchema,
  tdxStationOfLineSchema,
  tdxStationSchema,
  unwrap,
} from "./schemas.mts";
import type { TdxEndpointSet } from "./systems.mts";

export type TdxRawBundle = {
  station: unknown;
  line: unknown | null;
  stationOfLine: unknown;
  s2sDistance: unknown | null;
};

export function normalizeColor(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const hex = raw.trim().replace(/^#/, "").toUpperCase();
  return /^[0-9A-F]{6}$/.test(hex) ? `#${hex}` : null;
}

const clean = (v: string | null | undefined) => {
  const t = v?.trim();
  return t ? t : null;
};

export function normalizeTdx(
  systemCode: string,
  endpoints: TdxEndpointSet,
  raw: TdxRawBundle,
  sourceMeta: Record<string, unknown> = {},
): { snapshot: NormalizedSnapshotInput; issues: string[] } {
  const issues: string[] = [];
  const keys = endpoints.v3Keys;

  const stations = unwrap(tdxStationSchema, raw.station, keys?.station ?? "Stations").flatMap(
    (s) => {
      const nameZh = clean(s.StationName.Zh_tw);
      if (!nameZh) {
        issues.push(`車站 ${s.StationID} 缺中文名稱，略過`);
        return [];
      }
      const lon = s.StationPosition?.PositionLon;
      const lat = s.StationPosition?.PositionLat;
      return [
        {
          externalId: s.StationID,
          nameZh,
          nameEn: clean(s.StationName.En),
          address: clean(s.StationAddress),
          position: typeof lon === "number" && typeof lat === "number" ? { lon, lat } : null,
        },
      ];
    },
  );
  const stationIds = new Set(stations.map((s) => s.externalId));

  const sol = unwrap(
    tdxStationOfLineSchema,
    raw.stationOfLine,
    keys?.stationOfLine ?? "StationOfLines",
  );

  const lines =
    endpoints.line && raw.line !== null
      ? unwrap(tdxLineSchema, raw.line, keys?.line ?? "Lines").map((l) => {
          const color = normalizeColor(l.LineColor);
          if (l.LineColor && !color)
            issues.push(`路線 ${l.LineID} 顏色格式無法辨識：${l.LineColor}`);
          return {
            externalId: l.LineID,
            nameZh: clean(l.LineName?.Zh_tw),
            nameEn: clean(l.LineName?.En),
            color,
            lineKind:
              l.IsBranch === true
                ? ("branch" as const)
                : l.IsBranch === false
                  ? ("main" as const)
                  : null,
          };
        })
      : [...new Set(sol.map((x) => x.LineID))].map((id) => ({ externalId: id }));
  const lineIds = new Set(lines.map((l) => l.externalId));

  // 同一 LineID 出現多次時，以 LineNo（或出現順序）區分分岔型態（BR-14 variant）
  const occurrences = new Map<string, number>();
  for (const x of sol) occurrences.set(x.LineID, (occurrences.get(x.LineID) ?? 0) + 1);
  const seen = new Map<string, number>();

  const lineStations = sol.flatMap((x) => {
    if (!lineIds.has(x.LineID)) {
      issues.push(`站序參照的路線 ${x.LineID} 不在路線清單中，略過`);
      return [];
    }
    const n = (seen.get(x.LineID) ?? 0) + 1;
    seen.set(x.LineID, n);
    const variant = (occurrences.get(x.LineID) ?? 1) > 1 ? slugify(x.LineNo ?? `v${n}`) : "main";
    return x.Stations.flatMap((st) => {
      if (!stationIds.has(st.StationID)) {
        issues.push(`路線 ${x.LineID} 的站序引用了車站清單中沒有的 ${st.StationID}，略過`);
        return [];
      }
      return [
        {
          lineExternalId: x.LineID,
          variant,
          seq: st.Sequence,
          stationExternalId: st.StationID,
          kmMarker: typeof st.CumulativeDistance === "number" ? st.CumulativeDistance : null,
        },
      ];
    });
  });

  const distances =
    raw.s2sDistance === null
      ? []
      : unwrap(tdxS2SDistanceSchema, raw.s2sDistance, "Lines").flatMap((line) =>
          (line.Stations ?? []).flatMap((d) => {
            if (typeof d.Distance !== "number" || d.Distance <= 0) return [];
            if (!stationIds.has(d.From.StationID) || !stationIds.has(d.To.StationID)) {
              issues.push(`站間距離引用未知車站 ${d.From.StationID}→${d.To.StationID}，略過`);
              return [];
            }
            return [
              {
                fromStationExternalId: d.From.StationID,
                toStationExternalId: d.To.StationID,
                km: d.Distance,
              },
            ];
          }),
        );

  return {
    snapshot: {
      sourceCode: "tdx",
      systemCode,
      sourceMeta,
      stations,
      lines,
      lineStations,
      distances,
    },
    issues,
  };
}
