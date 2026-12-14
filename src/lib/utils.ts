import { createCn } from "cn/config";

/**
 * 合併 Tailwind 類別（clsx + tailwind-merge 相容）。
 * 必須註冊專案自訂的字級 Token（globals.css 的 --text-*），否則 merge 會把
 * `text-nav` 誤判為文字顏色，與 `text-muted-foreground` 衝突而被刪除。
 * 新增 --text-* Token 時請同步加到這裡。
 */
export const cn = createCn({
  extend: { theme: { text: ["nav", "stat"] } },
});
