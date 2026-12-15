import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Info, MapIcon } from "lucide-react";
import { Page, PageHeader } from "@/components/layout/page";
import { Button } from "@/components/ui/button";
import { findLine, getRailNetwork, LINE_KIND_LABELS } from "@/data/rail/network";
import { lineLengthKm, segmentLengthLookup, variantKm } from "@/domain/rail/line-km";
import { formatKm } from "@/features/rail/labels";
import { LineDiagramView } from "@/features/rail/line-diagram-view";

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
        <LineDiagramView line={line} net={net} />
        <aside className="flex flex-col gap-3 text-sm lg:order-last">
          <p className="flex gap-2 rounded-md bg-card p-3 ring-1 ring-foreground/10">
            <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <span>
              車站造訪率、路段完乘率、搭乘里程與「只看未造訪車站」會在登入與紀錄功能上線後（Phase
              4）提供。
            </span>
          </p>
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
