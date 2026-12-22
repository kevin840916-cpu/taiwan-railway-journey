import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ChevronLeft, MapIcon, Plus } from "lucide-react";
import { Page, PageHeader } from "@/components/layout/page";
import { Button } from "@/components/ui/button";
import { loadLineProgress, loadStatusMap } from "@/data/journal/progress";
import { lineKey } from "@/data/journal/records";
import {
  findLine,
  getRailNetwork,
  LINE_KIND_LABELS,
  type RailLine,
  type RailNetwork,
} from "@/data/rail/network";
import { lineLengthKm, segmentLengthLookup, variantKm } from "@/domain/rail/line-km";
import { formatKm } from "@/features/rail/labels";
import { LineDiagramView } from "@/features/rail/line-diagram-view";
import { CompletionSummary, ViewNote } from "@/features/records/completion";
import { UnvisitedFilter } from "@/features/records/unvisited-filter";

export function generateStaticParams() {
  return getRailNetwork().lines.map((l) => ({ system: l.system, line: l.code }));
}

export async function generateMetadata({
  params,
}: PageProps<"/lines/[system]/[line]">): Promise<Metadata> {
  const { system, line } = await params;
  const l = findLine(system, line);
  const s = getRailNetwork().systemByCode.get(system);
  return { title: l && s ? `${l.nameZh}（${s.nameZh}）` : "找不到路線" };
}

// 驗收 3-5：垂直站序圖，分岔分欄、環狀線標示回到起點。
// 私人部分（狀態圖示、完成率、只看未造訪）放在 Suspense 內；讀取期間先顯示只有主資料的站序圖。
export default async function LinePage({ params }: PageProps<"/lines/[system]/[line]">) {
  const { system: systemCode, line: lineCode } = await params;
  const net = getRailNetwork();
  const system = net.systemByCode.get(systemCode);
  const line = findLine(systemCode, lineCode);
  if (!system || !line) notFound();
  const lengthOf = segmentLengthLookup(net.segments);
  const mainVariant = line.variants.find((v) => v.id === "main") ?? line.variants[0];
  const mainKm = mainVariant ? variantKm(mainVariant, lengthOf) : null;
  const total = mainKm ? lineLengthKm(line, mainKm, lengthOf) : null;
  const estimated = line.variants.some((v) => variantKm(v, lengthOf).estimated);
  const hasKm = line.variants.some((v) => variantKm(v, lengthOf).km.some((k) => k !== null));
  return (
    <Page mode="explore">
      <div className="px-4 pt-4 md:px-8">
        <Link
          href={`/lines/${system.code}`}
          className="inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          <ChevronLeft aria-hidden="true" className="size-4" />
          {system.nameZh}
        </Link>
      </div>
      <PageHeader
        title={line.nameZh}
        description={[system.nameZh, LINE_KIND_LABELS[line.kind] ?? line.kind, line.nameEn]
          .filter(Boolean)
          .join("・")}
        actions={
          <Button asChild variant="outline" className="hidden sm:inline-flex">
            <Link href={`/map?system=${system.code}`}>
              <MapIcon aria-hidden="true" />
              在地圖上查看
            </Link>
          </Button>
        }
      />
      <div className="grid gap-6 px-4 pb-8 md:px-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Suspense fallback={<LineDiagramView line={line} net={net} />}>
          <PrivateDiagram line={line} net={net} />
        </Suspense>
        <aside className="flex flex-col gap-3 text-sm lg:order-last">
          <Suspense fallback={null}>
            <LineProgress system={system.code} line={line.code} />
          </Suspense>
          <Button asChild variant="outline" className="h-11">
            <Link href={`/record/ride?system=${system.code}`}>
              <Plus aria-hidden="true" />
              新增區間乘車
            </Link>
          </Button>
          <div
            className="flex flex-col gap-1 rounded-md bg-card p-3 text-muted-foreground ring-1 ring-foreground/10"
            data-testid="line-km-note"
          >
            {total !== null && (
              <p className="text-foreground">
                {line.isLoop ? "一圈" : "主線全長"}
                {formatKm(total, { estimated })}
                {estimated && "（估算）"}
              </p>
            )}
            <p>
              {!hasKm
                ? "此路線目前沒有里程資料。"
                : estimated
                  ? "此路線沒有官方里程；標示「約」的累計里程依 OpenStreetMap 軌道線型估算，僅供參考。"
                  : "里程為官方資料的累計里程。"}
            </p>
          </div>
          <Button asChild variant="outline" className="sm:hidden">
            <Link href={`/map?system=${system.code}`}>
              <MapIcon aria-hidden="true" />
              在地圖上查看
            </Link>
          </Button>
        </aside>
      </div>
    </Page>
  );
}

async function PrivateDiagram({ line, net }: { line: RailLine; net: RailNetwork }) {
  const statuses = await loadStatusMap();
  if (!statuses) return <LineDiagramView line={line} net={net} />;
  const codes = new Set(line.variants.flatMap((v) => v.stations));
  const remaining = [...codes].filter((c) => statuses.byCode.get(c) !== "unlocked").length;
  return (
    <UnvisitedFilter remaining={remaining}>
      <LineDiagramView line={line} net={net} statuses={statuses.byCode} />
    </UnvisitedFilter>
  );
}

async function LineProgress({ system, line }: { system: string; line: string }) {
  const p = await loadLineProgress();
  const c = p?.byLine.get(lineKey(system, line));
  if (!p || !c) return null;
  return (
    <div className="flex flex-col gap-3 rounded-md bg-card p-3 ring-1 ring-foreground/10">
      <h2 className="font-semibold">我們的進度</h2>
      <CompletionSummary c={c} />
      <ViewNote label={p.view.label} fallback={p.view.query.fallback} />
    </div>
  );
}
