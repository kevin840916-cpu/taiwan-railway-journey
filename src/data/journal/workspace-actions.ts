"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { INVITE_TTL_DAYS, hashInviteToken, newInviteToken } from "@/data/auth/invitation-token";
import { createSupabaseServerClient } from "@/data/supabase/server";
import { VIEWS } from "@/domain/journal/view";
import { requireMember, requireOwner } from "./viewer";

export type InviteFormState = { invitePath?: string; error?: string };

/** owner 建立邀請：原始 token 只在這次回應中出現一次，資料庫只存雜湊（SECURITY §2）。 */
export async function createInvitation(
  _prev: InviteFormState,
  form: FormData,
): Promise<InviteFormState> {
  const viewer = await requireOwner();
  const rawEmail = String(form.get("email") ?? "").trim();
  const email = rawEmail === "" ? null : z.email().safeParse(rawEmail.toLowerCase());
  if (email && !email.success) return { error: "請輸入正確的 Email，或留空不限定。" };

  const token = newInviteToken();
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("workspace_invitations").insert({
    workspace_id: viewer.workspaceId,
    token_hash: hashInviteToken(token),
    invited_email: email ? email.data : null,
    invited_by: viewer.userId,
    expires_at: new Date(Date.now() + INVITE_TTL_DAYS * 86_400_000).toISOString(),
  });
  if (error) return { error: "建立邀請失敗，請稍後再試。" };
  revalidatePath("/settings/workspace/invite");
  return { invitePath: `/invite/${token}` };
}

export async function revokeInvitation(form: FormData): Promise<void> {
  await requireOwner();
  const id = z.uuid().parse(form.get("id"));
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("workspace_invitations")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", id)
    .is("accepted_at", null);
  if (error) throw new Error("撤銷邀請失敗");
  revalidatePath("/settings/workspace/invite");
}

export type ProfileFormState = { saved?: boolean; error?: string };

export async function updateProfile(
  _prev: ProfileFormState,
  form: FormData,
): Promise<ProfileFormState> {
  const viewer = await requireMember();
  const parsed = z
    .object({
      displayName: z.string().trim().min(1, "請輸入顯示名稱").max(40, "顯示名稱最多 40 字"),
      defaultView: z.enum(VIEWS),
    })
    .safeParse({ displayName: form.get("displayName"), defaultView: form.get("defaultView") });
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("profiles")
    .update({
      display_name: parsed.data.displayName,
      preferences: { defaultView: parsed.data.defaultView },
    })
    .eq("id", viewer.userId);
  if (error) return { error: "儲存失敗，請稍後再試。" };
  revalidatePath("/", "layout");
  return { saved: true };
}
