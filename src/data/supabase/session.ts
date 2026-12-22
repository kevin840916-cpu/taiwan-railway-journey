import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { readSupabaseConfig } from "./config";

/**
 * proxy.ts 使用：刷新 Supabase Session（必要時更新 cookie），並回傳登入者 id。
 * 未設定 Supabase 時一律視為未登入（fail closed）。
 */
export async function refreshSession(
  request: NextRequest,
): Promise<{ response: NextResponse; userId: string | null }> {
  let response = NextResponse.next({ request });
  const config = readSupabaseConfig();
  if (!config) return { response, userId: null };

  const supabase = createServerClient(config.url, config.publishableKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) response.cookies.set(name, value, options);
      },
    },
  });
  // getClaims() 會驗證 JWT 簽章（必要時向 Auth 伺服器確認），不信任未驗證的 cookie 內容。
  const { data, error } = await supabase.auth.getClaims();
  const sub = !error && typeof data?.claims?.sub === "string" ? data.claims.sub : null;
  return { response, userId: sub };
}
