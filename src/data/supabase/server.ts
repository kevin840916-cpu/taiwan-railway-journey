import "server-only";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { readSupabaseConfig } from "./config";

/**
 * 以目前登入者身分連線的 Supabase 用戶端（RLS 依 auth.uid() 生效）。
 * 預設 schema 為 journal；讀鐵道主資料請用 `.schema("rail")`。
 */
export async function createSupabaseServerClient() {
  const config = readSupabaseConfig();
  if (!config) throw new Error("尚未設定 Supabase（SUPABASE_URL、SUPABASE_PUBLISHABLE_KEY）");
  const store = await cookies();
  // supabase-js 建立時會在背景讀取 Date.now()；先宣告接下來是請求期的 IO，
  // 避免 Cache Components 預先繪製時報「unstable value」錯誤。
  await io();
  return createServerClient(config.url, config.publishableKey, {
    db: { schema: "journal" },
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) store.set(name, value, options);
        } catch {
          // Server Component 內不能寫 cookie；Session 由 proxy.ts 刷新，這裡忽略即可。
        }
      },
    },
  });
}
