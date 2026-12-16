import "server-only";
import { z } from "zod";

// Supabase 連線設定（D-61）。只在伺服器端讀取：網站所有私人資料都經由 Server Component、
// Server Action 或 Route Handler 存取，瀏覽器不直接連 Supabase，因此不需要 NEXT_PUBLIC_ 變數。
const configSchema = z.object({
  url: z.url(),
  publishableKey: z.string().min(20),
});

export type SupabaseConfig = z.infer<typeof configSchema>;

/** 未設定或格式錯誤時回傳 null（登入頁顯示「尚未設定」，所有私人頁面一律拒絕）。 */
export function readSupabaseConfig(): SupabaseConfig | null {
  const parsed = configSchema.safeParse({
    url: process.env.SUPABASE_URL,
    publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY,
  });
  return parsed.success ? parsed.data : null;
}

export function readSecretKey(): string | null {
  const key = process.env.SUPABASE_SECRET_KEY;
  return key && key.length >= 20 ? key : null;
}
