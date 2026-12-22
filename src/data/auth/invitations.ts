import "server-only";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/data/supabase/admin";
import { readSecretKey, readSupabaseConfig } from "@/data/supabase/config";
import { hashInviteToken, isWellFormedToken } from "./invitation-token";

export type InvitationStatus =
  | { kind: "valid"; workspaceName: string; invitedEmail: string | null; expiresAt: string }
  | { kind: "invalid" | "revoked" | "accepted" | "expired" | "unavailable"; message: string };

const row = z.object({
  invited_email: z.string().nullable(),
  expires_at: z.string(),
  accepted_at: z.string().nullable(),
  revoked_at: z.string().nullable(),
  workspaces: z.object({ name: z.string() }).nullable(),
});

/** 以伺服器端權限檢查邀請連結（只依 token 雜湊查詢，不回傳空間內其他資料）。 */
export async function checkInvitation(token: string): Promise<InvitationStatus> {
  if (!readSupabaseConfig() || !readSecretKey()) {
    return { kind: "unavailable", message: "網站尚未完成登入設定。" };
  }
  if (!isWellFormedToken(token)) return { kind: "invalid", message: "邀請連結無效。" };
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("workspace_invitations")
    .select("invited_email, expires_at, accepted_at, revoked_at, workspaces(name)")
    .eq("token_hash", hashInviteToken(token))
    .maybeSingle();
  if (error) return { kind: "unavailable", message: "目前無法確認邀請，請稍後再試。" };
  if (!data) return { kind: "invalid", message: "邀請連結無效。" };
  const inv = row.parse(data);
  if (inv.revoked_at)
    return { kind: "revoked", message: "邀請連結已撤銷，請向邀請你的人索取新連結。" };
  if (inv.accepted_at)
    return { kind: "accepted", message: "邀請連結已使用過。已加入的人請直接登入。" };
  if (new Date(inv.expires_at).getTime() <= Date.now()) {
    return { kind: "expired", message: "邀請連結已過期，請向邀請你的人索取新連結。" };
  }
  return {
    kind: "valid",
    workspaceName: inv.workspaces?.name ?? "共享空間",
    invitedEmail: inv.invited_email,
    expiresAt: inv.expires_at,
  };
}
