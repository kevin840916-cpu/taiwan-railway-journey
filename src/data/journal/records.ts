import "server-only";
// 私人紀錄的讀取（Phase 4）。一律以登入者身分查詢，RLS 決定可見範圍；統計全部由資料庫函式計算（BR-90）。
import { z } from "zod";
import { createSupabaseServerClient } from "@/data/supabase/server";
import { parsePrecision, type DatePrecision } from "@/domain/journal/dates";
import { resolveView, type ViewKey, type ViewQuery } from "@/domain/journal/view";
import type { MemberViewer } from "./viewer";

export type StationStatusKey = "unvisited" | "passed" | "unlocked";

export interface StationStatusInfo {
  code: string;
  status: StationStatusKey;
  firstOn: string | null;
  firstPrecision: DatePrecision | null;
  lastOn: string | null;
  lastPrecision: DatePrecision | null;
  visitCount: number;
}

const precision = z
  .string()
  .nullable()
  .transform((v) => (v === null ? null : parsePrecision(v)));

const statusRow = z.object({
  station_code: z.string(),
  status: z.enum(["unvisited", "passed", "unlocked"]),
  first_on: z.string().nullable(),
  first_precision: precision,
  last_on: z.string().nullable(),
  last_precision: precision,
  visit_count: z.coerce.number(),
});

export function viewQueryOf(viewer: MemberViewer, view: ViewKey): ViewQuery {
  return resolveView(
    view,
    viewer.userId,
    viewer.members.map((m) => m.userId),
  );
}

function rpcArgs(viewer: MemberViewer, q: ViewQuery) {
  return { ws: viewer.workspaceId, users: q.users, mode: q.mode };
}

/** 目前視角下有造訪或經過紀錄的車站（沒有出現的車站即未造訪）。 */
export async function getStationStatuses(
  viewer: MemberViewer,
  view: ViewKey,
): Promise<{ query: ViewQuery; stations: StationStatusInfo[] }> {
  const query = viewQueryOf(viewer, view);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("station_status", rpcArgs(viewer, query));
  if (error) throw new Error(`讀取車站狀態失敗：${error.message}`);
  const stations = z
    .array(statusRow)
    .parse(data)
    .map((r) => ({
      code: r.station_code,
      status: r.status,
      firstOn: r.first_on,
      firstPrecision: r.first_precision,
      lastOn: r.last_on,
      lastPrecision: r.last_precision,
      visitCount: r.visit_count,
    }));
  return { query, stations };
}

const completionRow = z.object({
  stations_total: z.coerce.number(),
  stations_unlocked: z.coerce.number(),
  segments_total: z.coerce.number(),
  segments_ridden: z.coerce.number(),
  length_total_m: z.coerce.number(),
  length_ridden_m: z.coerce.number(),
  missing_length_count: z.coerce.number(),
  estimated_length_count: z.coerce.number(),
});

export type Completion = {
  stationsTotal: number;
  stationsUnlocked: number;
  segmentsTotal: number;
  segmentsRidden: number;
  lengthTotalM: number;
  lengthRiddenM: number;
  /** 分母中沒有長度的路段數（BR-13b：有缺時完乘率改用路段數） */
  missingLengthCount: number;
  /** 分母中長度為線型估算的路段數 */
  estimatedLengthCount: number;
};

function toCompletion(r: z.infer<typeof completionRow>): Completion {
  return {
    stationsTotal: r.stations_total,
    stationsUnlocked: r.stations_unlocked,
    segmentsTotal: r.segments_total,
    segmentsRidden: r.segments_ridden,
    lengthTotalM: r.length_total_m,
    lengthRiddenM: r.length_ridden_m,
    missingLengthCount: r.missing_length_count,
    estimatedLengthCount: r.estimated_length_count,
  };
}

/** 各系統完成率（現行路網分母，BR-34）。key 為系統代碼。 */
export async function getSystemCompletion(
  viewer: MemberViewer,
  view: ViewKey,
): Promise<{ query: ViewQuery; bySystem: Map<string, Completion> }> {
  const query = viewQueryOf(viewer, view);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("system_completion", rpcArgs(viewer, query));
  if (error) throw new Error(`讀取系統完成率失敗：${error.message}`);
  const rows = z.array(completionRow.extend({ system_code: z.string() })).parse(data);
  return { query, bySystem: new Map(rows.map((r) => [r.system_code, toCompletion(r)])) };
}

/** 各路線完成率。key 為 `系統代碼/路線代碼`（路線代碼只在系統內唯一），用 lineKey() 產生。 */
export async function getLineCompletion(
  viewer: MemberViewer,
  view: ViewKey,
): Promise<{ query: ViewQuery; byLine: Map<string, Completion> }> {
  const query = viewQueryOf(viewer, view);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("line_completion", rpcArgs(viewer, query));
  if (error) throw new Error(`讀取路線完成率失敗：${error.message}`);
  const rows = z
    .array(completionRow.extend({ system_code: z.string(), line_code: z.string() }))
    .parse(data);
  return {
    query,
    byLine: new Map(rows.map((r) => [lineKey(r.system_code, r.line_code), toCompletion(r)])),
  };
}

export function lineKey(system: string, line: string): string {
  return `${system}/${line}`;
}

export type Mileage = {
  cumulativeM: number;
  uniqueM: number;
  cumulativeEstimatedM: number;
  uniqueEstimatedM: number;
  missingCount: number;
};

export async function getMileage(viewer: MemberViewer, view: ViewKey): Promise<Mileage> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("mileage", rpcArgs(viewer, viewQueryOf(viewer, view)));
  if (error) throw new Error(`讀取里程失敗：${error.message}`);
  const [r] = z
    .array(
      z.object({
        cumulative_m: z.coerce.number(),
        unique_m: z.coerce.number(),
        cumulative_estimated_m: z.coerce.number(),
        unique_estimated_m: z.coerce.number(),
        missing_length_count: z.coerce.number(),
      }),
    )
    .parse(data);
  return {
    cumulativeM: r?.cumulative_m ?? 0,
    uniqueM: r?.unique_m ?? 0,
    cumulativeEstimatedM: r?.cumulative_estimated_m ?? 0,
    uniqueEstimatedM: r?.unique_estimated_m ?? 0,
    missingCount: r?.missing_length_count ?? 0,
  };
}

// ===== 單筆紀錄 =====

const visitRow = z.object({
  id: z.uuid(),
  station_id: z.uuid(),
  site_id: z.uuid(),
  ride_id: z.uuid().nullable(),
  visited_on: z.string().nullable(),
  date_precision: z.enum(["day", "month", "year", "unknown"]),
  arrival_mode: z.string().nullable(),
  note: z.string().nullable(),
  created_via: z.string(),
  created_by: z.uuid(),
  deleted_at: z.string().nullable(),
  visit_participants: z.array(z.object({ user_id: z.uuid() })),
});

export interface VisitRecord {
  id: string;
  siteKey: string | null;
  rideId: string | null;
  visitedOn: string | null;
  precision: DatePrecision;
  arrivalMode: string | null;
  note: string | null;
  createdVia: string;
  createdBy: string;
  deleted: boolean;
  participants: string[];
}

const VISIT_COLUMNS =
  "id, station_id, site_id, ride_id, visited_on, date_precision, arrival_mode, note, created_via, created_by, deleted_at, visit_participants(user_id)";

async function siteKeyMap(stationId: string): Promise<Map<string, string>> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("site_keys", { p_station_id: stationId });
  if (error) throw new Error(`讀取站址失敗：${error.message}`);
  const rows = z.array(z.object({ site_id: z.uuid(), site_key: z.string() })).parse(data);
  return new Map(rows.map((r) => [r.site_id, r.site_key]));
}

function toVisit(r: z.infer<typeof visitRow>, keys: Map<string, string>): VisitRecord {
  return {
    id: r.id,
    siteKey: keys.get(r.site_id) ?? null,
    rideId: r.ride_id,
    visitedOn: r.visited_on,
    precision: r.date_precision,
    arrivalMode: r.arrival_mode,
    note: r.note,
    createdVia: r.created_via,
    createdBy: r.created_by,
    deleted: r.deleted_at !== null,
    participants: r.visit_participants.map((p) => p.user_id),
  };
}

/** 車站的歷次造訪（新到舊；日期不詳排最後）。車站代碼不存在時回傳空陣列。 */
export async function getStationVisits(stationCode: string): Promise<VisitRecord[]> {
  const supabase = await createSupabaseServerClient();
  const { data: stationId, error: idErr } = await supabase.rpc("station_id_by_code", {
    p_code: stationCode,
  });
  if (idErr) return [];
  const id = z.uuid().parse(stationId);
  const [{ data, error }, keys] = await Promise.all([
    supabase
      .from("station_visits")
      .select(VISIT_COLUMNS)
      .eq("station_id", id)
      .is("deleted_at", null)
      .order("visited_on", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false }),
    siteKeyMap(id),
  ]);
  if (error) throw new Error(`讀取造訪紀錄失敗：${error.message}`);
  return z
    .array(visitRow)
    .parse(data)
    .map((r) => toVisit(r, keys));
}

/** 單筆造訪（含已刪除，供復原）；看不到或不存在時回傳 null。stationCode 由呼叫端以 id 對照靜態資料取得。 */
export async function getVisit(
  visitId: string,
): Promise<(VisitRecord & { stationId: string }) | null> {
  if (!z.uuid().safeParse(visitId).success) return null;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("station_visits")
    .select(VISIT_COLUMNS)
    .eq("id", visitId)
    .maybeSingle();
  if (error) throw new Error(`讀取造訪紀錄失敗：${error.message}`);
  if (!data) return null;
  const row = visitRow.parse(data);
  return { ...toVisit(row, await siteKeyMap(row.station_id)), stationId: row.station_id };
}

/** 車站 id → 代碼（rail.stations 不在 API 公開的 schema；以 journal 函式查詢） */
export async function stationCodeOf(stationId: string): Promise<string | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("station_code_by_id", { p_id: stationId });
  if (error) return null;
  return typeof data === "string" ? data : null;
}

const rideRow = z.object({
  id: z.uuid(),
  ride_on: z.string().nullable(),
  date_precision: z.enum(["day", "month", "year", "unknown"]),
  train_no: z.string().nullable(),
  train_type: z.string().nullable(),
  note: z.string().nullable(),
  created_by: z.uuid(),
  deleted_at: z.string().nullable(),
  ride_participants: z.array(z.object({ user_id: z.uuid() })),
});

export interface RideRecord {
  id: string;
  systemCode: string;
  /** 依搭乘順序的車站代碼 */
  path: string[];
  rideOn: string | null;
  precision: DatePrecision;
  trainNo: string | null;
  trainType: string | null;
  note: string | null;
  createdBy: string;
  deleted: boolean;
  participants: string[];
  /** 隨這次乘車登記的造訪數 */
  visitCount: number;
}

export async function getRide(rideId: string): Promise<RideRecord | null> {
  if (!z.uuid().safeParse(rideId).success) return null;
  const supabase = await createSupabaseServerClient();
  const [{ data, error }, { data: pathData, error: pathErr }, { count }] = await Promise.all([
    supabase
      .from("train_rides")
      .select(
        "id, ride_on, date_precision, train_no, train_type, note, created_by, deleted_at, ride_participants(user_id)",
      )
      .eq("id", rideId)
      .maybeSingle(),
    supabase.rpc("ride_path", { p_ride_id: rideId }),
    supabase
      .from("station_visits")
      .select("id", { count: "exact", head: true })
      .eq("ride_id", rideId)
      .is("deleted_at", null),
  ]);
  if (error) throw new Error(`讀取乘車紀錄失敗：${error.message}`);
  if (!data) return null;
  if (pathErr) throw new Error(`讀取乘車路徑失敗：${pathErr.message}`);
  const row = rideRow.parse(data);
  const path = z.object({ system_code: z.string(), stations: z.array(z.string()) });
  const [p] = z.array(path).parse(pathData);
  if (!p) return null;
  return {
    id: row.id,
    systemCode: p.system_code,
    path: p.stations,
    rideOn: row.ride_on,
    precision: row.date_precision,
    trainNo: row.train_no,
    trainType: row.train_type,
    note: row.note,
    createdBy: row.created_by,
    deleted: row.deleted_at !== null,
    participants: row.ride_participants.map((r) => r.user_id),
    visitCount: count ?? 0,
  };
}

export type RecentRide = {
  id: string;
  systemCode: string;
  from: string;
  to: string;
  stationCount: number;
  rideOn: string | null;
  precision: DatePrecision;
};

/**
 * 最近的乘車（共享空間全部，不分視角），讓沒有隨乘車登記造訪的乘車也找得到。
 * 依乘車日期新到舊；日期不詳的排在最後。
 */
export async function getRecentRides(limit = 5): Promise<RecentRide[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("train_rides")
    .select("id, ride_on, date_precision")
    .is("deleted_at", null)
    .order("ride_on", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`讀取乘車紀錄失敗：${error.message}`);
  const rows = z.array(rideRow.pick({ id: true, ride_on: true, date_precision: true })).parse(data);
  const pathRow = z.object({ system_code: z.string(), stations: z.array(z.string()) });
  const paths = await Promise.all(
    rows.map(async (r) => {
      const { data: p, error: e } = await supabase.rpc("ride_path", { p_ride_id: r.id });
      if (e) throw new Error(`讀取乘車路徑失敗：${e.message}`);
      return z.array(pathRow).parse(p)[0];
    }),
  );
  return rows.flatMap((r, i) => {
    const p = paths[i];
    if (!p || p.stations.length < 2) return [];
    return [
      {
        id: r.id,
        systemCode: p.system_code,
        from: p.stations[0]!,
        to: p.stations.at(-1)!,
        stationCount: p.stations.length,
        rideOn: r.ride_on,
        precision: r.date_precision,
      },
    ];
  });
}
