"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/data/supabase/admin";
import { readSupabaseConfig } from "@/data/supabase/config";
import { createSupabaseServerClient } from "@/data/supabase/server";
import { safeNextPath } from "@/lib/public-paths";
import { hashInviteToken, isWellFormedToken } from "./invitation-token";
import { checkInvitation } from "./invitations";

export type AuthFormState =
  | { step: "email"; error?: string; email?: string }
  | { step: "code"; email: string; displayName?: string; error?: string; notice?: string };

const emailSchema = z.email("請輸入正確的 Email").transform((v) => v.trim().toLowerCase());
const codeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, "驗證碼是 6 位數字");
const nameSchema = z.string().trim().min(1, "請輸入顯示名稱").max(40, "顯示名稱最多 40 字");

function friendlyAuthError(message: string): string {
  if (/rate limit|too many|security purposes/i.test(message))
    return "寄送太頻繁，請稍候 1 分鐘再試。";
  if (/expired|invalid/i.test(message)) return "驗證碼錯誤或已過期，請重新輸入或重寄。";
  return "目前無法完成，請稍後再試。";
}

/** 登入第 1 步：寄送 6 位數驗證碼。只寄給已存在的帳號（公開註冊關閉，D-20）。 */
export async function sendLoginCode(_prev: AuthFormState, form: FormData): Promise<AuthFormState> {
  if (!readSupabaseConfig()) return { step: "email", error: "網站尚未完成登入設定。" };
  const email = emailSchema.safeParse(form.get("email"));
  if (!email.success) return { step: "email", error: email.error.issues[0]!.message };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: email.data,
    options: { shouldCreateUser: false },
  });
  // 未受邀的 Email 也顯示相同訊息，不透露哪些 Email 有帳號；只有寄送頻率限制如實告知。
  if (error && /rate limit|too many|security purposes/i.test(error.message)) {
    return { step: "email", email: email.data, error: friendlyAuthError(error.message) };
  }
  return {
    step: "code",
    email: email.data,
    notice: "如果這個 Email 已受邀加入，你會收到 6 位數驗證碼。",
  };
}

/** 登入第 2 步：驗證碼正確即登入並導回原頁面。 */
export async function verifyLoginCode(
  _prev: AuthFormState,
  form: FormData,
): Promise<AuthFormState> {
  const email = emailSchema.safeParse(form.get("email"));
  if (!email.success) return { step: "email", error: "請重新輸入 Email。" };
  const code = codeSchema.safeParse(form.get("code"));
  if (!code.success)
    return { step: "code", email: email.data, error: code.error.issues[0]!.message };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.verifyOtp({
    email: email.data,
    token: code.data,
    type: "email",
  });
  if (error) return { step: "code", email: email.data, error: friendlyAuthError(error.message) };
  redirect(safeNextPath(form.get("next")));
}

export async function signOut(): Promise<void> {
  if (readSupabaseConfig()) {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  }
  redirect("/login");
}

/**
 * 接受邀請第 1 步：確認邀請有效，必要時建立帳號，再寄驗證碼到受邀者的 Email。
 * 帳號要等第 2 步輸入驗證碼（證明 Email 是本人）後才加入共享空間。
 */
export async function startInvite(_prev: AuthFormState, form: FormData): Promise<AuthFormState> {
  const token = String(form.get("token") ?? "");
  const email = emailSchema.safeParse(form.get("email"));
  const name = nameSchema.safeParse(form.get("displayName"));
  if (!email.success) return { step: "email", error: email.error.issues[0]!.message };
  if (!name.success)
    return { step: "email", email: email.data, error: name.error.issues[0]!.message };

  const status = await checkInvitation(token);
  if (status.kind !== "valid") return { step: "email", email: email.data, error: status.message };
  if (status.invitedEmail && status.invitedEmail.toLowerCase() !== email.data) {
    return { step: "email", email: email.data, error: "這個邀請不是寄給此 Email。" };
  }

  const admin = createSupabaseAdminClient();
  const created = await admin.auth.admin.createUser({ email: email.data, email_confirm: true });
  if (created.error && created.error.code !== "email_exists") {
    return { step: "email", email: email.data, error: "目前無法建立帳號，請稍後再試。" };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: email.data,
    options: { shouldCreateUser: false },
  });
  if (error) return { step: "email", email: email.data, error: friendlyAuthError(error.message) };
  return {
    step: "code",
    email: email.data,
    displayName: name.data,
    notice: "驗證碼已寄出，請到信箱查看。",
  };
}

/** 接受邀請第 2 步：驗證碼正確後登入，並以伺服器端權限加入共享空間。 */
export async function finishInvite(_prev: AuthFormState, form: FormData): Promise<AuthFormState> {
  const token = String(form.get("token") ?? "");
  const email = emailSchema.safeParse(form.get("email"));
  const name = nameSchema.safeParse(form.get("displayName"));
  const code = codeSchema.safeParse(form.get("code"));
  if (!email.success || !name.success || !isWellFormedToken(token)) {
    return { step: "email", error: "請重新填寫。" };
  }
  if (!code.success) {
    return {
      step: "code",
      email: email.data,
      displayName: name.data,
      error: code.error.issues[0]!.message,
    };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.verifyOtp({
    email: email.data,
    token: code.data,
    type: "email",
  });
  if (error || !data.user) {
    return {
      step: "code",
      email: email.data,
      displayName: name.data,
      error: friendlyAuthError(error?.message ?? ""),
    };
  }

  const admin = createSupabaseAdminClient();
  const { error: acceptError } = await admin.rpc("accept_invitation", {
    p_token_hash: hashInviteToken(token),
    p_user_id: data.user.id,
    p_display_name: name.data,
  });
  if (acceptError) {
    const message = /已加入共享空間/.test(acceptError.message)
      ? "此帳號已加入共享空間。"
      : /已使用|已撤銷|已過期|無效|不是寄給/.exec(acceptError.message)
        ? `無法加入：${acceptError.message}`
        : "目前無法加入，請稍後再試。";
    if (message === "此帳號已加入共享空間。") redirect("/map");
    return { step: "code", email: email.data, displayName: name.data, error: message };
  }
  redirect("/map");
}
