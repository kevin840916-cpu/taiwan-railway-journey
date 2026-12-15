import Link from "next/link";
import { CornerDownRight, Repeat2 } from "lucide-react";
import {
  STATION_STATUS_LABEL,
  StationStatusIcon,
  type StationStatus,
} from "@/components/station/station-status-badge";
import type { RailLine, RailNetwork } from "@/data/rail/network";
import { cn } from "@/lib/utils";
import { buildLineDiagram } from "@/domain/rail/line-diagram";
import { segmentLengthLookup, variantKm } from "@/domain/rail/line-km";
import { formatKm } from "./labels";

interface LineDiagramViewProps {
  line: RailLine;
  net: RailNetwork;
  /** 登入成員才有：依預設視角的車站狀態。沒有時只畫主資料（空心圓不代表狀態）。 */
  statuses?: ReadonlyMap<string, StationStatus>;
}

/**
 * 垂直站序圖（UI_SPEC §4）：站名、里程、轉乘；有 statuses 時加上造訪狀態圖示與文字。
 * 已解鎖的車站帶 `group-data-[only=unvisited]:hidden`，給「只看未造訪車站」切換用。
 */
export function LineDiagramView({ line, net, statuses }: LineDiagramViewProps) {
  const diagram = buildLineDiagram(line);
  // 里程以各 variant 自己的累計為準（分岔有自己的起算點）；沒有官方里程時以路段長度估算（BR-13）
  const lengthOf = segmentLengthLookup(net.segments);
  const kmOf = new Map<string, { km: number | null; estimated: boolean }>();
  for (const v of line.variants) {
    const r = variantKm(v, lengthOf);
    v.stations.forEach((code, i) => {
      if (kmOf.get(code)?.km == null) kmOf.set(code, { km: r.km[i], estimated: r.estimated });
    });
  }

  const renderStation = (code: string) => {
    const station = net.stationByCode.get(code);
    if (!station) return null;
    const otherLines = (net.linesByStation.get(code) ?? [])
      .map((r) => r.line)
      .filter((l, i, arr) => l.code !== line.code && arr.findIndex((x) => x.code === l.code) === i);
    const group = station.group ? net.groupByCode.get(station.group) : undefined;
    const transfers = group
      ? group.stations
          .filter((c) => c !== code)
          .map((c) => net.stationByCode.get(c))
          .filter((s) => s !== undefined)
      : [];
    const km = formatKm(kmOf.get(code)?.km, { estimated: kmOf.get(code)?.estimated });
    const status = statuses ? (statuses.get(code) ?? "unvisited") : null;
    const visited = status === "unlocked" || status === "explored";
    return (
      <li
        key={code}
        className={cn("relative pl-8", visited && "group-data-[only=unvisited]:hidden")}
        data-station={code}
        data-status={status ?? undefined}
      >
        {status ? (
          <StationStatusIcon status={status} className="absolute top-3 left-[3px] bg-card" />
        ) : (
          /* 站點：空心圓，只代表「車站」，不代表造訪狀態 */
          <span
            aria-hidden="true"
            className="absolute top-3.5 left-[7px] size-3 rounded-full border-2 border-foreground bg-card"
          />
        )}
        <Link
          href={`/stations/${code}`}
          className="flex min-h-11 flex-wrap items-baseline gap-x-2 rounded-md py-2 pr-2 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
        >
          <span className="font-medium">{station.nameZh}</span>
          {status && status !== "unvisited" && (
            <span className="text-xs text-muted-foreground">{STATION_STATUS_LABEL[status]}</span>
          )}
          {station.nameEn && (
            <span className="text-xs text-muted-foreground" lang="en">
              {station.nameEn}
            </span>
          )}
          {km && <span className="ml-auto font-mono text-xs text-muted-foreground">{km}</span>}
        </Link>
        {(otherLines.length > 0 || transfers.length > 0) && (
          <p className="-mt-1 pb-2 text-xs text-muted-foreground">
            {otherLines.length > 0 && <>同站路線：{otherLines.map((l) => l.nameZh).join("、")}</>}
            {otherLines.length > 0 && transfers.length > 0 && "｜"}
            {transfers.length > 0 && (
              <>
                轉乘：
                {transfers
                  .map((s) => `${net.systemByCode.get(s.system)?.nameZh ?? s.system}${s.nameZh}`)
                  .join("、")}
              </>
            )}
          </p>
        )}
      </li>
    );
  };

  return (
    <div className="flex flex-col gap-6" data-testid="line-diagram">
      <section aria-labelledby="diagram-main">
        <h2 id="diagram-main" className="mb-2 text-lg font-semibold">
          站序（{diagram.main.length} 站）
        </h2>
        <ol className="relative before:absolute before:top-4 before:bottom-4 before:left-3 before:w-0.5 before:bg-rail">
          {diagram.main.map(renderStation)}
        </ol>
        {diagram.loopsBackTo && (
          <p className="mt-1 flex items-center gap-2 pl-8 text-sm text-muted-foreground">
            <Repeat2 aria-hidden="true" className="size-4" />
            環狀線：回到起點 {net.stationByCode.get(diagram.loopsBackTo)?.nameZh}
          </p>
        )}
      </section>
      {diagram.branches.map((b) => {
        const from = b.forkFrom ? net.stationByCode.get(b.forkFrom)?.nameZh : null;
        const id = `diagram-${b.variant}`;
        return (
          <section key={b.variant} aria-labelledby={id} data-variant={b.variant}>
            <h2 id={id} className="mb-2 flex items-center gap-2 text-lg font-semibold">
              <CornerDownRight aria-hidden="true" className="size-5" />
              分岔{from ? `：自${from}` : ""}（{b.stations.length} 站）
            </h2>
            <ol className="relative before:absolute before:top-4 before:bottom-4 before:left-3 before:w-0.5 before:bg-rail">
              {b.stations.map(renderStation)}
            </ol>
          </section>
        );
      })}
    </div>
  );
}
