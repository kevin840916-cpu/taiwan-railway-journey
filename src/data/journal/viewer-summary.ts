import "server-only";
import type { ViewerSummary } from "@/features/auth/viewer-context";
import { requireMember } from "./viewer";

/** (app) 版面使用：確認成員資格（否則導向登入或等待頁），只回傳畫面需要的欄位。 */
export async function getViewerSummary(): Promise<ViewerSummary> {
  const v = await requireMember();
  return {
    userId: v.userId,
    displayName: v.displayName,
    role: v.role,
    workspaceName: v.workspaceName,
    members: v.members.map((m) => ({ userId: m.userId, displayName: m.displayName })),
    defaultView: v.defaultView,
  };
}
