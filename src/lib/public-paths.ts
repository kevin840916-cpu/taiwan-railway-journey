// 不需登入的路徑（ROUTES §1、§5）；proxy.ts 使用，獨立成檔以便單元測試。
export function isPublicPath(pathname: string): boolean {
  return pathname === "/login" || pathname.startsWith("/invite/") || pathname === "/api/health";
}

/** 登入後導回的路徑：只接受站內相對路徑，避免開放式重新導向。 */
export function safeNextPath(value: unknown, fallback = "/map"): string {
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\")
  ) {
    return fallback;
  }
  if (value === "/login" || value.startsWith("/login?") || value.startsWith("/invite/"))
    return fallback;
  return value;
}
