// 鐵道主資料（D-53）：讀取版控的靜態匯出檔並建立索引。網站中只有本檔讀取匯出檔。
// 匯出檔由 `npm run export:rail` 從容器內資料庫產生；Phase 4 改讀 Supabase 時只換這一層。
import raw from "./generated/rail-network.json";
import { railNetworkSchema, type RailNetworkData } from "../schemas/rail-network";

export type RailSystem = RailNetworkData["systems"][number];
export type RailOperator = RailNetworkData["operators"][number];
export type RailLine = RailNetworkData["lines"][number];
export type RailStation = RailNetworkData["stations"][number];
export type StationSite = RailStation["sites"][number];
export type StationGroup = RailNetworkData["groups"][number];
export type RailSegment = RailNetworkData["segments"][number];

/** 車站所屬路線（一站可屬多條線，例如共用路段） */
export type StationLineRef = { line: RailLine; variant: string; seq: number };

export type RailNetwork = {
  operators: RailOperator[];
  systems: RailSystem[];
  lines: RailLine[];
  stations: RailStation[];
  groups: StationGroup[];
  segments: RailSegment[];
  systemByCode: Map<string, RailSystem>;
  operatorByCode: Map<string, RailOperator>;
  stationByCode: Map<string, RailStation>;
  groupByCode: Map<string, StationGroup>;
  linesBySystem: Map<string, RailLine[]>;
  stationsBySystem: Map<string, RailStation[]>;
  linesByStation: Map<string, StationLineRef[]>;
};

/** 驗證並建立索引；資料不一致（參照不存在的車站等）時直接丟出錯誤，不顯示錯的資料。 */
export function buildRailNetwork(input: unknown): RailNetwork {
  const data = railNetworkSchema.parse(input);
  const systemByCode = new Map(data.systems.map((s) => [s.code, s]));
  const operatorByCode = new Map(data.operators.map((o) => [o.code, o]));
  const stationByCode = new Map(data.stations.map((s) => [s.code, s]));
  const groupByCode = new Map(data.groups.map((g) => [g.code, g]));
  const fail = (msg: string) => {
    throw new Error(`鐵道資料不一致：${msg}`);
  };

  for (const s of data.systems)
    if (!operatorByCode.has(s.operator)) fail(`系統 ${s.code} 的業者 ${s.operator}`);
  for (const s of data.stations) {
    if (!systemByCode.has(s.system)) fail(`車站 ${s.code} 的系統 ${s.system}`);
    if (s.group && !groupByCode.has(s.group)) fail(`車站 ${s.code} 的群組 ${s.group}`);
  }
  for (const g of data.groups) {
    for (const c of g.stations)
      if (stationByCode.get(c)?.group !== g.code) fail(`群組 ${g.code} 的車站 ${c}`);
  }
  for (const seg of data.segments) {
    if (!stationByCode.has(seg.a) || !stationByCode.has(seg.b)) fail(`路段 ${seg.a}~${seg.b}`);
  }

  const linesBySystem = new Map<string, RailLine[]>();
  const stationsBySystem = new Map<string, RailStation[]>();
  const linesByStation = new Map<string, StationLineRef[]>();
  for (const s of data.systems) {
    linesBySystem.set(s.code, []);
    stationsBySystem.set(s.code, []);
  }
  for (const st of data.stations) stationsBySystem.get(st.system)!.push(st);
  for (const line of data.lines) {
    if (!systemByCode.has(line.system)) fail(`路線 ${line.code} 的系統 ${line.system}`);
    linesBySystem.get(line.system)!.push(line);
    for (const v of line.variants) {
      if (v.km && v.km.length !== v.stations.length) fail(`路線 ${line.code} ${v.id} 的里程筆數`);
      v.stations.forEach((code, i) => {
        const st = stationByCode.get(code);
        if (!st || st.system !== line.system) fail(`路線 ${line.code} 的車站 ${code}`);
        const refs = linesByStation.get(code) ?? [];
        // 同一路線的 variant 共用站只記一次（主線優先，BR-22）
        if (!refs.some((r) => r.line === line)) refs.push({ line, variant: v.id, seq: i + 1 });
        linesByStation.set(code, refs);
      });
    }
  }

  return {
    ...data,
    systemByCode,
    operatorByCode,
    stationByCode,
    groupByCode,
    linesBySystem,
    stationsBySystem,
    linesByStation,
  };
}

let cached: RailNetwork | undefined;

export function getRailNetwork(): RailNetwork {
  cached ??= buildRailNetwork(raw);
  return cached;
}

/** 現行站址（地圖點位與「在地圖上查看」用） */
export function currentSite(station: RailStation): StationSite | undefined {
  return station.sites.find((s) => s.key === "current") ?? station.sites[0];
}

export function findLine(system: string, code: string): RailLine | undefined {
  return getRailNetwork()
    .linesBySystem.get(system)
    ?.find((l) => l.code === code);
}

export const SYSTEM_TYPE_LABELS: Record<RailSystem["type"], string> = {
  conventional: "傳統鐵路",
  high_speed: "高速鐵路",
  forest: "森林鐵路",
  metro: "捷運",
  light_rail: "輕軌",
  sugar: "糖業鐵道",
  tourist: "觀光鐵道",
  heritage: "文化資產鐵道",
};

export const STATION_STATUS_LABELS: Record<RailStation["status"], string> = {
  planned: "規劃中",
  operating: "營運中",
  suspended: "暫停營運",
  closed: "已停駛",
};

export const LINE_KIND_LABELS: Record<string, string> = {
  main: "幹線",
  branch: "支線",
  loop: "環狀線",
};
