import { NextResponse, type NextRequest } from "next/server";
import { refreshSession } from "@/data/supabase/session";
import { isPublicPath } from "@/lib/public-paths";

// 第一層權限（ROUTES.md、SECURITY.md）：刷新 Session，未登入者導向 /login。
// 成員資格與 owner 權限在頁面與 Server Action 內以 requireMember()／requireOwner() 再檢查一次。

export async function proxy(request: NextRequest) {
  const { response, userId } = await refreshSession(request);
  const { pathname, search } = request.nextUrl;
  if (isPublicPath(pathname) || userId) return response;

  // API 不導向登入頁（呼叫端是程式，不是瀏覽器頁面），直接回 401。
  if (pathname.startsWith("/api/")) {
    const res = NextResponse.json({ error: "unauthenticated" }, { status: 401 });
    for (const cookie of response.cookies.getAll()) res.cookies.set(cookie);
    return res;
  }

  const login = new URL("/login", request.url);
  if (pathname !== "/") login.searchParams.set("next", `${pathname}${search}`);
  const redirect = NextResponse.redirect(login);
  // 刷新過程若清除了失效的 Session cookie，也要帶到導向回應上。
  for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
  return redirect;
}

export const config = {
  // 排除 Next.js 靜態資源與 public/ 內有副檔名的檔案（圖示、鐵道公開資料檔）。
  matcher: ["/((?!_next/static|_next/image|.*\\.(?:svg|png|ico|webmanifest|json|txt|xml)$).*)"],
};
