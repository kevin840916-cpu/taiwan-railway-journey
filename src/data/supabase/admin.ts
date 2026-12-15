import "server-only";
import { createClient } from "@supabase/supabase-js";
import { readSecretKey, readSupabaseConfig } from "./config";

/**
 * 具 service_role 權限的用戶端（略過 RLS）。只用於：建立受邀者帳號、接受邀請、檢查邀請連結。
 * 絕不可傳到瀏覽器；呼叫前必須先在伺服器端完成權限檢查。
 */
export function createSupabaseAdminClient() {
  const config = readSupabaseConfig();
  const secret = readSecretKey();
  if (!config || !secret) throw new Error("尚未設定 Supabase 伺服器金鑰（SUPABASE_SECRET_KEY）");
  return createClient(config.url, secret, {
    db: { schema: "journal" },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
