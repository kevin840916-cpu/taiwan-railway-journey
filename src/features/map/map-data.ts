// 地圖頁傳給瀏覽器的精簡資料（伺服器端由 getRailNetwork 產生）。只含公開鐵道主資料。
import { RAIL_GEOMETRY_URL } from "@/data/rail/geometry";
import { currentSite, type RailNetwork } from "@/data/rail/network";
import { siteChoices } from "@/features/rail/labels";

export type MapStation = {
  code: string;
  nameZh: string;
  nameEn: string | null;
  system: string;
  systemName: string;
  lon: number;
  lat: number;
  group: string | null;
  aliases: { name: string; type: string }[];
  lines: string[];
  /** 多站址車站的站址選項（登記造訪時選擇）；只有一個站址時為空陣列 */
  sites: { key: string; label: string }[];
};

export type MapGroup = {
  code: string;
  nameZh: string;
  lon: number;
  lat: number;
  stations: string[];
};
export type MapSystem = { code: string; nameZh: string; stationCount: number };
export type MapLineString = {
  system: string;
  line: string;
  nameZh: string;
  /** 站序（只含有座標的車站；環狀線尾端補回第一站） */
  stations: string[];
  /** 站與站之間的直線（線型檔載入前、或載入失敗時顯示） */
  coordinates: [number, number][];
};

export type MapData = {
  systems: MapSystem[];
  stations: MapStation[];
  groups: MapGroup[];
  lines: MapLineString[];
  /** 路段線型檔網址（D-60），瀏覽器載入後再取得 */
  geometryUrl: string;
};

export function buildMapData(net: RailNetwork): MapData {
  const stations: MapStation[] = [];
  for (const s of net.stations) {
    const site = currentSite(s);
    // 沒有座標的車站不畫在地圖上（不補假座標）；仍可從路線頁與車站頁查看
    if (!site || site.lon === null || site.lat === null) continue;
    stations.push({
      code: s.code,
      nameZh: s.nameZh,
      nameEn: s.nameEn,
      system: s.system,
      systemName: net.systemByCode.get(s.system)!.nameZh,
      lon: site.lon,
      lat: site.lat,
      group: s.group,
      aliases: s.aliases ?? [],
      lines: (net.linesByStation.get(s.code) ?? []).map((r) => r.line.nameZh),
      sites: s.sites.length > 1 ? siteChoices(s.sites) : [],
    });
  }
  const byCode = new Map(stations.map((s) => [s.code, s]));

  const lines: MapLineString[] = [];
  for (const line of net.lines) {
    for (const v of line.variants) {
      const located = v.stations.map((c) => byCode.get(c)).filter((s): s is MapStation => !!s);
      // 環狀線（BR-14）：最後一站接回第一站
      if (line.isLoop && v.id === "main" && located.length > 2) located.push(located[0]);
      if (located.length >= 2) {
        lines.push({
          system: line.system,
          line: line.code,
          nameZh: line.nameZh,
          stations: located.map((s) => s.code),
          coordinates: located.map((s) => [s.lon, s.lat] as [number, number]),
        });
      }
    }
  }

  return {
    systems: net.systems.map((y) => ({
      code: y.code,
      nameZh: y.nameZh,
      stationCount: net.stationsBySystem.get(y.code)?.length ?? 0,
    })),
    stations,
    groups: net.groups
      .filter((g) => g.lon !== null && g.lat !== null)
      .map((g) => ({
        code: g.code,
        nameZh: g.nameZh,
        lon: g.lon!,
        lat: g.lat!,
        stations: g.stations,
      })),
    lines,
    geometryUrl: RAIL_GEOMETRY_URL,
  };
}
