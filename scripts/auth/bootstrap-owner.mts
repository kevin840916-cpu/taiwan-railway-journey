// 建立第一位使用者（共享空間 owner）。公開註冊關閉（D-20），第一個帳號只能由此指令建立；
// 之後的成員一律經邀請連結加入。可重複執行：帳號或成員資格已存在時不會重複建立。
//
// 環境變數（不得寫進版控）：
//   SUPABASE_URL、SUPABASE_SECRET_KEY（伺服器金鑰）
//   OWNER_EMAIL、OWNER_NAME（顯示名稱）、WORKSPACE_NAME（選填，預設「我們的鐵道日記」）
// 用法：npm run bootstrap:owner
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

const env = z
  .object({
    SUPABASE_URL: z.url(),
    SUPABASE_SECRET_KEY: z.string().min(20),
    OWNER_EMAIL: z.email(),
    OWNER_NAME: z.string().trim().min(1).max(40),
    WORKSPACE_NAME: z.string().trim().min(1).max(60).default("我們的鐵道日記"),
  })
  .safeParse(process.env);

if (!env.success) {
  console.error("缺少或格式錯誤的環境變數：");
  for (const issue of env.error.issues)
    console.error(`- ${issue.path.join(".")}：${issue.message}`);
  process.exit(1);
}
const { SUPABASE_URL, SUPABASE_SECRET_KEY, OWNER_EMAIL, OWNER_NAME, WORKSPACE_NAME } = env.data;

const admin = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
  db: { schema: "journal" },
  auth: { persistSession: false, autoRefreshToken: false },
});

async function findUserId(email: string): Promise<string | null> {
  for (let page = 1; page <= 10; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 100 });
    if (error) throw new Error(`讀取帳號清單失敗：${error.message}`);
    const hit = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
    if (hit) return hit.id;
    if (data.users.length < 100) return null;
  }
  return null;
}

const email = OWNER_EMAIL.toLowerCase();
let userId = await findUserId(email);
if (userId) {
  console.log("帳號已存在，沿用。");
} else {
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (error || !data.user) throw new Error(`建立帳號失敗：${error?.message}`);
  userId = data.user.id;
  console.log("已建立帳號。");
}

const { data: ws, error } = await admin.rpc("bootstrap_owner", {
  p_user_id: userId,
  p_display_name: OWNER_NAME,
  p_workspace_name: WORKSPACE_NAME,
});
if (error) throw new Error(`建立共享空間失敗：${error.message}`);
console.log(ws ? "完成：已建立或沿用共享空間。請到網站以 Email 驗證碼登入。" : "完成。");
