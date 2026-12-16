import "server-only";
import { z } from "zod";
import { createSupabaseServerClient } from "@/data/supabase/server";

export interface InvitationListItem {
  id: string;
  invitedEmail: string | null;
  createdAt: string;
  expiresAt: string;
  state: "pending" | "accepted" | "revoked" | "expired";
}

const row = z.object({
  id: z.uuid(),
  invited_email: z.string().nullable(),
  created_at: z.string(),
  expires_at: z.string(),
  accepted_at: z.string().nullable(),
  revoked_at: z.string().nullable(),
});

/** owner 看得到的邀請（RLS：只有 owner 可讀）；不含 token 雜湊。 */
export async function listInvitations(workspaceId: string): Promise<InvitationListItem[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("workspace_invitations")
    .select("id, invited_email, created_at, expires_at, accepted_at, revoked_at")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) throw new Error(`讀取邀請失敗：${error.message}`);
  const now = Date.now();
  return z
    .array(row)
    .parse(data)
    .map((r) => ({
      id: r.id,
      invitedEmail: r.invited_email,
      createdAt: r.created_at,
      expiresAt: r.expires_at,
      state: r.accepted_at
        ? "accepted"
        : r.revoked_at
          ? "revoked"
          : new Date(r.expires_at).getTime() <= now
            ? "expired"
            : "pending",
    }));
}
