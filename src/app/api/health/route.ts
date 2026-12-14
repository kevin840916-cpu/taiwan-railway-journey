// 健康檢查（ROUTES.md：公開）。只回報服務可回應，不含任何設定或私人資訊。
export function GET() {
  return Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
}
