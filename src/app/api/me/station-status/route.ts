// 目前視角的車站狀態（地圖在畫好後才向這裡取得，不影響第一次繪製，NFR-01）。
// 私人資料：只回給共享空間成員，且不得被任何快取保存。
import { getStationStatuses } from "@/data/journal/records";
import { getViewer } from "@/data/journal/viewer";
import { parseView } from "@/domain/journal/view";

const PRIVATE = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const viewer = await getViewer();
  if (viewer.kind === "anonymous") {
    return Response.json({ error: "unauthenticated" }, { status: 401, headers: PRIVATE });
  }
  if (viewer.kind === "pending") {
    return Response.json({ error: "not-a-member" }, { status: 403, headers: PRIVATE });
  }
  const url = new URL(request.url);
  const view = parseView(url.searchParams.get("view")) ?? viewer.defaultView;
  try {
    const { query, stations } = await getStationStatuses(viewer, view);
    return Response.json(
      {
        view,
        fallback: query.fallback,
        stations: stations.map((s) => [
          s.code,
          s.status,
          s.visitCount,
          s.firstOn,
          s.firstPrecision,
          s.lastOn,
          s.lastPrecision,
        ]),
      },
      { headers: PRIVATE },
    );
  } catch {
    return Response.json({ error: "unavailable" }, { status: 503, headers: PRIVATE });
  }
}
