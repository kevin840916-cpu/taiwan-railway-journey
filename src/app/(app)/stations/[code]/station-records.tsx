// 車站頁「我們的紀錄」（UI_SPEC §5-4、5-5）：私人資料，請求時才讀取（放在 Suspense 內）。
import Link from "next/link";
import { ChevronRight, Plus } from "lucide-react";
import { StationStatusBadge } from "@/components/station/station-status-badge";
import { Button } from "@/components/ui/button";
import { getStationStatuses, getStationVisits } from "@/data/journal/records";
import { getViewer } from "@/data/journal/viewer";
import { arrivalModeLabel } from "@/domain/journal/arrival";
import { formatFuzzyDate } from "@/domain/journal/dates";
import { viewLabel } from "@/domain/journal/view";

export async function StationRecords({
  code,
  siteLabels,
}: {
  code: string;
  /** 站址 key → 顯示文字（多站址車站才需要標示） */
  siteLabels: Map<string, string>;
}) {
  const viewer = await getViewer();
  if (viewer.kind !== "member") return null;
  const [{ query, stations }, visits] = await Promise.all([
    getStationStatuses(viewer, viewer.defaultView),
    getStationVisits(code),
  ]);
  const entry = stations.find((s) => s.code === code);
  const names = new Map(viewer.members.map((m) => [m.userId, m.displayName]));
  const label = viewLabel(viewer.defaultView, viewer.userId, viewer.members);

  return (
    <div className="flex flex-col gap-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <StationStatusBadge status={entry?.status ?? "unvisited"} />
        <span className="text-muted-foreground">
          視角：{label}
          {query.fallback && "（另一半加入前只顯示你的足跡）"}
        </span>
      </div>
      {entry && entry.visitCount > 0 && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt className="text-muted-foreground">造訪次數</dt>
          <dd>{entry.visitCount} 次</dd>
          {entry.firstOn && (
            <>
              <dt className="text-muted-foreground">首次造訪</dt>
              <dd>{formatFuzzyDate(entry.firstOn, entry.firstPrecision ?? "day")}</dd>
            </>
          )}
          {entry.lastOn && entry.visitCount > 1 && (
            <>
              <dt className="text-muted-foreground">最近造訪</dt>
              <dd>{formatFuzzyDate(entry.lastOn, entry.lastPrecision ?? "day")}</dd>
            </>
          )}
        </dl>
      )}
      <Button asChild className="h-11 self-start">
        <Link href={`/record/visit?station=${code}`}>
          <Plus aria-hidden="true" />
          登記造訪
        </Link>
      </Button>

      <h3 className="mt-2 font-medium">歷次造訪（共享空間全部紀錄）</h3>
      {visits.length === 0 ? (
        <p className="text-muted-foreground">還沒有造訪紀錄。</p>
      ) : (
        <ul className="flex flex-col divide-y rounded-md border">
          {visits.map((v) => {
            const mode = arrivalModeLabel(v.arrivalMode);
            const site = v.siteKey && siteLabels.size > 1 ? siteLabels.get(v.siteKey) : null;
            return (
              <li key={v.id}>
                <Link
                  href={`/visits/${v.id}`}
                  className="flex min-h-11 items-center gap-2 px-3 py-2 hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <span className="flex-1">
                    <span className="block font-medium">
                      {formatFuzzyDate(v.visitedOn, v.precision)}
                    </span>
                    <span className="block text-muted-foreground">
                      {v.participants.map((id) => names.get(id) ?? "成員").join("、")}
                      {mode && `｜${mode}`}
                      {v.rideId && "｜隨乘車登記"}
                      {site && `｜${site}`}
                    </span>
                    {v.note && <span className="mt-1 line-clamp-2 block">{v.note}</span>}
                  </span>
                  <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
