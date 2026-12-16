"use server";
// 登記造訪與乘車（Phase 4）。伺服器端再驗證一次輸入，寫入一律以登入者身分呼叫資料庫函式，RLS 照常生效。
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getRailNetwork } from "@/data/rail/network";
import { createSupabaseServerClient } from "@/data/supabase/server";
import { ARRIVAL_MODES } from "@/domain/journal/arrival";
import { DATE_PRECISIONS, toStoredDate } from "@/domain/journal/dates";
import { VIEWS } from "@/domain/journal/view";
import { findRouteOptions, isSameRoute } from "@/domain/rail/route";
import { requireMember, type MemberViewer } from "./viewer";

export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

const dateInput = z.object({
  precision: z.enum(DATE_PRECISIONS),
  value: z.string().max(10).nullable(),
});

const participantsInput = z.array(z.uuid()).min(1, "至少要選一位參與者").max(10);
const noteInput = z.string().max(2000, "心得最多 2000 字").nullable().optional();

function checkParticipants(viewer: MemberViewer, ids: string[]): string | null {
  const members = new Set(viewer.members.map((m) => m.userId));
  return ids.every((id) => members.has(id)) ? null : "參與者必須是共享空間成員";
}

function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? "輸入內容不正確";
}

/** 資料庫錯誤訊息 → 使用者看得懂的說明；不顯示技術細節（UI_SPEC §0.3）。 */
function friendlyDbError(message: string): string {
  if (/至少要有一位參與者/.test(message)) return "至少要選一位參與者。";
  if (/找不到車站站址/.test(message)) return "找不到這個站址，請重新選擇。";
  if (/路網沒有/.test(message)) return "路網資料在這兩站之間沒有路段，請改選經由站。";
  if (/row-level security|permission denied/i.test(message)) return "你沒有權限修改這筆紀錄。";
  return "儲存失敗，請稍後再試。你輸入的內容仍保留在表單中。";
}

function revalidateRecords(stationCodes: string[]) {
  for (const code of stationCodes) revalidatePath(`/stations/${code}`);
  revalidatePath("/lines", "layout");
}

// ===== 造訪 =====

const visitInput = z.object({
  stationCode: z.string().regex(/^[a-z0-9-]+$/),
  siteKey: z
    .string()
    .regex(/^[a-z0-9_-]+$/)
    .nullable(),
  date: dateInput,
  participants: participantsInput,
  arrivalMode: z.enum(ARRIVAL_MODES).nullable().optional(),
  note: noteInput,
});
export type VisitInput = z.input<typeof visitInput>;

export async function recordVisit(
  input: VisitInput,
): Promise<ActionResult<{ visitId: string; stationName: string; firstUnlock: boolean }>> {
  const viewer = await requireMember();
  const parsed = visitInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const v = parsed.data;
  const station = getRailNetwork().stationByCode.get(v.stationCode);
  if (!station) return { ok: false, error: "找不到這座車站。" };
  if (v.siteKey && !station.sites.some((s) => s.key === v.siteKey)) {
    return { ok: false, error: "找不到這個站址，請重新選擇。" };
  }
  const stored = toStoredDate(v.date);
  if (!stored) return { ok: false, error: "日期不正確（不能是未來的日期）。" };
  const bad = checkParticipants(viewer, v.participants);
  if (bad) return { ok: false, error: bad };

  const supabase = await createSupabaseServerClient();
  // 送出前是否已有任何造訪：用來決定提示「已解鎖」或「已登記第 n 次造訪」（不影響計算）
  const { data: idData } = await supabase.rpc("station_id_by_code", { p_code: v.stationCode });
  const { count } = await supabase
    .from("station_visits")
    .select("id", { count: "exact", head: true })
    .eq("station_id", String(idData))
    .is("deleted_at", null);

  const { data, error } = await supabase.rpc("record_visit", {
    p_workspace_id: viewer.workspaceId,
    p_station_code: v.stationCode,
    p_site_key: v.siteKey,
    p_visited_on: stored.date,
    p_date_precision: stored.precision,
    p_participants: v.participants,
    p_arrival_mode: v.arrivalMode ?? null,
    p_note: v.note ?? null,
    p_created_via: "quick",
  });
  if (error) return { ok: false, error: friendlyDbError(error.message) };
  revalidateRecords([v.stationCode]);
  return {
    ok: true,
    data: { visitId: z.uuid().parse(data), stationName: station.nameZh, firstUnlock: !count },
  };
}

export async function updateVisit(
  visitId: string,
  input: Omit<VisitInput, "stationCode">,
): Promise<ActionResult> {
  const viewer = await requireMember();
  const id = z.uuid().safeParse(visitId);
  const parsed = visitInput.omit({ stationCode: true }).safeParse(input);
  if (!id.success) return { ok: false, error: "找不到這筆造訪紀錄。" };
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const v = parsed.data;
  const stored = toStoredDate(v.date);
  if (!stored) return { ok: false, error: "日期不正確（不能是未來的日期）。" };
  const bad = checkParticipants(viewer, v.participants);
  if (bad) return { ok: false, error: bad };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("update_visit", {
    p_visit_id: id.data,
    p_site_key: v.siteKey,
    p_visited_on: stored.date,
    p_date_precision: stored.precision,
    p_participants: v.participants,
    p_arrival_mode: v.arrivalMode ?? null,
    p_note: v.note ?? null,
  });
  if (error) return { ok: false, error: friendlyDbError(error.message) };
  revalidatePath(`/visits/${id.data}`);
  revalidatePath("/stations/[code]", "page");
  revalidatePath("/lines", "layout");
  return { ok: true, data: undefined };
}

/** 刪除（軟刪除）或復原造訪（4-8：送出後 5 秒內可復原；之後在造訪頁仍可刪除與復原）。 */
export async function setVisitDeleted(visitId: string, deleted: boolean): Promise<ActionResult> {
  await requireMember();
  const id = z.uuid().safeParse(visitId);
  if (!id.success) return { ok: false, error: "找不到這筆造訪紀錄。" };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("station_visits")
    .update({ deleted_at: deleted ? new Date().toISOString() : null })
    .eq("id", id.data)
    .select("id");
  if (error) return { ok: false, error: friendlyDbError(error.message) };
  if (!data?.length) return { ok: false, error: "找不到這筆造訪紀錄。" };
  revalidatePath(`/visits/${id.data}`);
  revalidatePath("/stations/[code]", "page");
  revalidatePath("/lines", "layout");
  return { ok: true, data: undefined };
}

// ===== 乘車 =====

const stationCode = z.string().regex(/^[a-z0-9-]+$/);
const rideInput = z.object({
  systemCode: stationCode,
  /** 上車站、經由站、下車站（使用者指定的點） */
  waypoints: z.array(stationCode).min(2).max(12),
  /** 使用者選定的完整路徑（車站順序） */
  path: z.array(stationCode).min(2).max(400),
  date: dateInput,
  participants: participantsInput,
  registerVisits: z.boolean(),
  trainNo: z.string().max(20, "車次最多 20 字").nullable().optional(),
  trainType: z.string().max(40, "車種最多 40 字").nullable().optional(),
  note: noteInput,
});
export type RideInput = z.input<typeof rideInput>;

export async function recordRide(
  input: RideInput,
): Promise<ActionResult<{ rideId: string; lengthM: number; stationCount: number }>> {
  const viewer = await requireMember();
  const parsed = rideInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const r = parsed.data;
  const net = getRailNetwork();
  if (!net.systemByCode.has(r.systemCode)) return { ok: false, error: "找不到這個鐵道系統。" };
  for (const code of r.waypoints) {
    if (net.stationByCode.get(code)?.system !== r.systemCode) {
      return { ok: false, error: "上下車站與經由站必須屬於同一個鐵道系統，跨系統請分段登記。" };
    }
  }
  // BR-11：伺服器端重新計算路徑選項，送來的路徑必須是其中之一（不接受任意車站序列）
  const edges = net.segments.filter((s) => s.system === r.systemCode);
  const result = findRouteOptions(edges, r.waypoints);
  if (!result.ok) {
    return {
      ok: false,
      error:
        result.reason === "same-station-needs-via"
          ? "上下車同一站時，請至少加入一個經由站。"
          : "路網資料無法連接這些車站，請確認車站或改選經由站。",
    };
  }
  const chosen = result.options.find((o) => isSameRoute(o.stations, r.path));
  if (!chosen) return { ok: false, error: "請選擇一條路徑。" };
  const stored = toStoredDate(r.date);
  if (!stored) return { ok: false, error: "日期不正確（不能是未來的日期）。" };
  const bad = checkParticipants(viewer, r.participants);
  if (bad) return { ok: false, error: bad };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("record_ride", {
    p_workspace_id: viewer.workspaceId,
    p_system_code: r.systemCode,
    p_path: r.path,
    p_ride_on: stored.date,
    p_date_precision: stored.precision,
    p_participants: r.participants,
    p_register_visits: r.registerVisits,
    p_train_no: r.trainNo ?? null,
    p_train_type: r.trainType ?? null,
    p_note: r.note ?? null,
  });
  if (error) return { ok: false, error: friendlyDbError(error.message) };
  revalidateRecords([r.path[0]!, r.path.at(-1)!]);
  return {
    ok: true,
    data: {
      rideId: z.uuid().parse(data),
      lengthM: chosen.lengthM,
      stationCount: chosen.stations.length,
    },
  };
}

const rideUpdateInput = rideInput.pick({
  date: true,
  participants: true,
  trainNo: true,
  trainType: true,
  note: true,
});

export async function updateRide(
  rideId: string,
  input: z.input<typeof rideUpdateInput>,
): Promise<ActionResult> {
  const viewer = await requireMember();
  const id = z.uuid().safeParse(rideId);
  const parsed = rideUpdateInput.safeParse(input);
  if (!id.success) return { ok: false, error: "找不到這筆乘車紀錄。" };
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const r = parsed.data;
  const stored = toStoredDate(r.date);
  if (!stored) return { ok: false, error: "日期不正確（不能是未來的日期）。" };
  const bad = checkParticipants(viewer, r.participants);
  if (bad) return { ok: false, error: bad };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("update_ride", {
    p_ride_id: id.data,
    p_ride_on: stored.date,
    p_date_precision: stored.precision,
    p_participants: r.participants,
    p_train_no: r.trainNo ?? null,
    p_train_type: r.trainType ?? null,
    p_note: r.note ?? null,
  });
  if (error) return { ok: false, error: friendlyDbError(error.message) };
  revalidatePath(`/rides/${id.data}`);
  revalidatePath("/lines", "layout");
  return { ok: true, data: undefined };
}

export async function setRideDeleted(rideId: string, deleted: boolean): Promise<ActionResult> {
  await requireMember();
  const id = z.uuid().safeParse(rideId);
  if (!id.success) return { ok: false, error: "找不到這筆乘車紀錄。" };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("set_ride_deleted", {
    p_ride_id: id.data,
    p_deleted: deleted,
  });
  if (error) {
    return {
      ok: false,
      error: /找不到/.test(error.message) ? "找不到這筆乘車紀錄。" : friendlyDbError(error.message),
    };
  }
  revalidatePath(`/rides/${id.data}`);
  revalidatePath("/stations/[code]", "page");
  revalidatePath("/lines", "layout");
  return { ok: true, data: undefined };
}

// ===== 視角偏好 =====

/** 切換視角時記住選擇（BR-53）。失敗不影響畫面，只是下次仍用舊的預設。 */
export async function saveDefaultView(view: string): Promise<void> {
  const viewer = await requireMember();
  const parsed = z.enum(VIEWS).safeParse(view);
  if (!parsed.success || parsed.data === viewer.defaultView) return;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("profiles")
    .select("preferences")
    .eq("id", viewer.userId)
    .maybeSingle();
  const prefs = (data?.preferences as Record<string, unknown> | null) ?? {};
  await supabase
    .from("profiles")
    .update({ preferences: { ...prefs, defaultView: parsed.data } })
    .eq("id", viewer.userId);
}
