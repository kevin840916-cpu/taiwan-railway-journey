import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ChevronLeft, ChevronRight, DatabaseIcon } from "lucide-react";
import { Page, PageHeader } from "@/components/layout/page";
import { EmptyState } from "@/components/states/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { lineKey } from "@/data/journal/records";
import { loadLineProgress, loadSystemProgress } from "@/data/journal/progress";
import { getRailNetwork, LINE_KIND_LABELS, SYSTEM_TYPE_LABELS } from "@/data/rail/network";
import { CompletionSummary, ViewNote } from "@/features/records/completion";
import { buildLineDiagram } from "@/domain/rail/line-diagram";

export function generateStaticParams() {
  return getRailNetwork().systems.map((s) => ({ system: s.code }));
}

export async function generateMetadata({
  params,
}: PageProps<"/lines/[system]">): Promise<Metadata> {
  const { system } = await params;
  return { title: getRailNetwork().systemByCode.get(system)?.nameZh ?? "找不到鐵道系統" };
}

export default async function SystemPage({ params }: PageProps<"/lines/[system]">) {
  const { system: code } = await params;
  const net = getRailNetwork();
  const system = net.systemByCode.get(code);
  if (!system) notFound();
  const lines = [...(net.linesBySystem.get(code) ?? [])].sort((a, b) => a.sortOrder - b.sortOrder);
  const stationCount = net.stationsBySystem.get(code)?.length ?? 0;
  const operator = net.operatorByCode.get(system.operator);
  return (
    <Page mode="explore">
      <div className="px-4 pt-4 md:px-8">
        <Link
          href="/lines"
          className="inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          <ChevronLeft aria-hidden="true" className="size-4" />
          鐵道路線
        </Link>
      </div>
      <PageHeader
        title={system.nameZh}
        description={[
          SYSTEM_TYPE_LABELS[system.type],
          operator?.nameZh,
          stationCount > 0 ? `${lines.length} 條路線、${stationCount} 座車站` : null,
        ]
          .filter(Boolean)
          .join("・")}
      />
      {lines.length > 0 && (
        <Suspense fallback={null}>
          <SystemOverview code={code} />
        </Suspense>
      )}
      {lines.length === 0 ? (
        <EmptyState
          icon={DatabaseIcon}
          title="此系統的路線資料尚未匯入"
          description="路線與站序只會從可查證的資料來源匯入，查不到就先空著，不使用猜測的資料。"
          action={
            <Button asChild variant="outline">
              <Link href="/settings/data/sources">查看資料來源</Link>
            </Button>
          }
        />
      ) : (
        <section aria-label="路線列表" className="px-4 pb-8 md:px-8">
          <ul className="grid gap-3 md:grid-cols-2">
            {lines.map((l) => {
              const d = buildLineDiagram(l);
              const first = net.stationByCode.get(d.main[0] ?? "")?.nameZh;
              const last = net.stationByCode.get(d.main[d.main.length - 1] ?? "")?.nameZh;
              return (
                <li key={l.code} data-line={l.code}>
                  <Link
                    href={`/lines/${code}/${l.code}`}
                    className="flex min-h-11 items-center gap-3 rounded-md bg-card p-4 ring-1 ring-foreground/10 transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-semibold">{l.nameZh}</h2>
                        <Badge variant="outline">{LINE_KIND_LABELS[l.kind] ?? l.kind}</Badge>
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {first}
                        {d.loopsBackTo
                          ? " → 環狀回到起點"
                          : last && last !== first
                            ? ` → ${last}`
                            : ""}
                        ・<span className="font-mono">{d.uniqueStationCount}</span> 站
                        {d.branches.length > 0 && `・含 ${d.branches.length} 條分岔`}
                      </p>
                      <Suspense fallback={null}>
                        <LineProgress system={code} line={l.code} />
                      </Suspense>
                    </div>
                    <ChevronRight
                      aria-hidden="true"
                      className="size-5 shrink-0 text-muted-foreground"
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </Page>
  );
}

async function SystemOverview({ code }: { code: string }) {
  const p = await loadSystemProgress();
  const c = p?.bySystem.get(code);
  if (!p || !c) return null;
  return (
    <section aria-label="系統完成率" className="flex max-w-xl flex-col gap-3 px-4 pb-4 md:px-8">
      <CompletionSummary c={c} />
      <ViewNote label={p.view.label} fallback={p.view.query.fallback} />
    </section>
  );
}

async function LineProgress({ system, line }: { system: string; line: string }) {
  const p = await loadLineProgress();
  const c = p?.byLine.get(lineKey(system, line));
  return c ? <CompletionSummary c={c} className="mt-3" /> : null;
}
