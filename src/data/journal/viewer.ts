import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { readSupabaseConfig } from "@/data/supabase/config";
import { createSupabaseServerClient } from "@/data/supabase/server";
import { DEFAULT_VIEW, parseView, type ViewKey } from "@/domain/journal/view";

export interface ViewerMember {
  userId: string;
  displayName: string;
  role: "owner" | "member";
}

export type Viewer =
  | { kind: "anonymous" }
  | { kind: "pending"; userId: string; email: string | null }
  | {
      kind: "member";
      userId: string;
      email: string | null;
      displayName: string;
      workspaceId: string;
      workspaceName: string;
      role: "owner" | "member";
      members: ViewerMember[];
      defaultView: ViewKey;
    };

const memberRow = z.object({
  workspace_id: z.uuid(),
  user_id: z.uuid(),
  role: z.enum(["owner", "member"]),
  joined_at: z.string(),
  workspaces: z.object({ name: z.string() }).nullable(),
});
const profileRow = z.object({
  id: z.uuid(),
  display_name: z.string(),
  preferences: z.record(z.string(), z.unknown()).nullable(),
});

/**
 * 目前使用者與其共享空間（每個請求只查一次）。
 * 以 getUser() 向 Auth 伺服器驗證 Session，不只信任 cookie（proxy.ts 只做第一層導向）。
 */
export const getViewer = cache(async (): Promise<Viewer> => {
  // 先讀取請求的 cookie：讓這段一定在請求時執行，不會在建置時預先算出「未登入」並寫進靜態頁面。
  await cookies();
  if (!readSupabaseConfig()) return { kind: "anonymous" };
  const supabase = await createSupabaseServerClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return { kind: "anonymous" };
  const userId = auth.user.id;
  const email = auth.user.email ?? null;

  const { data: memberships, error } = await supabase
    .from("workspace_members")
    .select("workspace_id, user_id, role, joined_at, workspaces(name)")
    .eq("user_id", userId)
    .order("joined_at");
  if (error) throw new Error(`讀取共享空間失敗：${error.message}`);
  const mine = z.array(memberRow).parse(memberships)[0];
  if (!mine) return { kind: "pending", userId, email };

  const [{ data: members, error: mErr }, { data: profiles, error: pErr }] = await Promise.all([
    supabase
      .from("workspace_members")
      .select("user_id, role, joined_at")
      .eq("workspace_id", mine.workspace_id)
      .order("joined_at"),
    supabase.from("profiles").select("id, display_name, preferences"),
  ]);
  if (mErr || pErr) throw new Error(`讀取成員失敗：${(mErr ?? pErr)?.message}`);
  const names = new Map(
    z
      .array(profileRow)
      .parse(profiles)
      .map((p) => [p.id, p]),
  );
  const memberList = z
    .array(z.object({ user_id: z.uuid(), role: z.enum(["owner", "member"]) }))
    .parse(members)
    .map((m) => ({
      userId: m.user_id,
      role: m.role,
      displayName: names.get(m.user_id)?.display_name ?? "成員",
    }));
  const me = names.get(userId);

  return {
    kind: "member",
    userId,
    email,
    displayName: me?.display_name ?? "我",
    workspaceId: mine.workspace_id,
    workspaceName: mine.workspaces?.name ?? "共享空間",
    role: mine.role,
    members: memberList,
    defaultView: parseView(me?.preferences?.defaultView) ?? DEFAULT_VIEW,
  };
});

export type MemberViewer = Extract<Viewer, { kind: "member" }>;

/** 頁面與 Server Action 的第二層檢查：未登入導向登入頁，未加入空間導向等待頁。 */
export async function requireMember(next?: string): Promise<MemberViewer> {
  const viewer = await getViewer();
  if (viewer.kind === "anonymous") {
    redirect(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
  }
  if (viewer.kind === "pending") redirect("/waiting");
  return viewer;
}

export async function requireOwner(): Promise<MemberViewer> {
  const viewer = await requireMember();
  if (viewer.role !== "owner") redirect("/settings");
  return viewer;
}
