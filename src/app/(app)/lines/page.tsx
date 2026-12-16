import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChevronRight } from "lucide-react";
import { Page, PageHeader } from "@/components/layout/page";
import { Badge } from "@/components/ui/badge";
import { loadMileage, loadSystemProgress } from "@/data/journal/progress";
import { getRecentRides } from "@/data/journal/records";
import { formatFuzzyDate } from "@/domain/journal/dates";
import { getRailNetwork, SYSTEM_TYPE_LABELS } from "@/data/rail/network";
import { CompletionSummary, ViewNote } from "@/features/records/completion";

export const metadata: Metadata = { title: "鐵道路線" };

// 驗收 3-5：系統分組卡片。數字全部由匯出資料與資料庫函式計算（CLAUDE.md §3 不硬編碼）。
// 私人進度（解鎖、完乘、里程）各自放在 Suspense 內，請求時才讀取；卡片本身仍是靜態的。
export default function LinesPage() {
  const net = getRailNetwork();
  const systems = [...net.systems].sort((a, b) => a.sortOrder - b.sortOrder);
  return (
    <Page mode="explore">
      <PageHeader title="鐵道路線" description="依鐵道系統瀏覽路線、站序與我們的完成率。" />
      <Suspense fallback={null}>
        <Overview />
      </Suspense>
      <section aria-label="鐵道系統" className="px-4 pb-8 md:px-8">
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {systems.map((s) => {
            const lines = net.linesBySystem.get(s.code) ?? [];
            const stations = net.stationsBySystem.get(s.code) ?? [];
            const operator = net.operatorByCode.get(s.operator);
            return (
              <li key={s.code} data-system={s.code}>
                <Link
                  href={`/lines/${s.code}`}
                  className="flex min-h-11 items-center gap-3 rounded-md bg-card p-4 ring-1 ring-foreground/10 transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold">{s.nameZh}</h2>
                      <Badge variant="outline">{SYSTEM_TYPE_LABELS[s.type]}</Badge>
                    </div>
                    {operator && (
                      <p className="mt-0.5 text-xs text-muted-foreground">{operator.nameZh}</p>
                    )}
                    <p className="mt-2 text-sm">
                      {stations.length > 0 ? (
                        <>
                          <span className="font-mono">{lines.length}</span> 條路線・
                          <span className="font-mono">{stations.length}</span> 座車站
                        </>
                      ) : (
                        <span className="text-muted-foreground">車站資料尚未收錄</span>
                      )}
                    </p>
                    {stations.length > 0 && (
                      <Suspense fallback={null}>
                        <SystemProgress code={s.code} />
                      </Suspense>
                    )}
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
    </Page>
  );
}

async function SystemProgress({ code }: { code: string }) {
  const p = await loadSystemProgress();
  const c = p?.bySystem.get(code);
  return c ? <CompletionSummary c={c} className="mt-3" /> : null;
}

/** 頁首：視角說明與搭乘里程（BR-13：累計與不重複分開；含估算長度時標示） */
async function Overview() {
  const [p, m] = await Promise.all([loadSystemProgress(), loadMileage()]);
  if (!p || !m) return null;
  const rides = await getRecentRides(5);
  const net = getRailNetwork();
  const name = (c: string) => net.stationByCode.get(c)?.nameZh ?? c;
  const km = (v: number) => (v / 1000).toLocaleString("zh-TW", { maximumFractionDigits: 1 });
  const { mileage } = m;
  return (
    <section aria-label="搭乘里程" className="flex flex-col gap-2 px-4 pb-4 md:px-8">
      <ViewNote label={p.view.label} fallback={p.view.query.fallback} />
      <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
        <div className="flex gap-2">
          <dt className="text-muted-foreground">不重複搭乘里程</dt>
          <dd className="font-mono">{km(mileage.uniqueM)} km</dd>
        </div>
        <div className="flex gap-2">
          <dt className="text-muted-foreground">累計搭乘里程</dt>
          <dd className="font-mono">{km(mileage.cumulativeM)} km</dd>
        </div>
      </dl>
      {(mileage.uniqueEstimatedM > 0 || mileage.missingCount > 0) && (
        <p className="text-xs text-muted-foreground">
          {mileage.uniqueEstimatedM > 0 &&
            `其中約 ${km(mileage.uniqueEstimatedM)} km 為依軌道線型估算的里程。`}
          {mileage.missingCount > 0 && `有 ${mileage.missingCount} 段沒有里程資料，未計入。`}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <h2 className="font-medium">最近的乘車</h2>
        <Link href="/record/ride" className="min-h-11 content-center underline underline-offset-4">
          新增乘車
        </Link>
      </div>
      {rides.length === 0 ? (
        <p className="text-sm text-muted-foreground">還沒有乘車紀錄。</p>
      ) : (
        <ul className="flex flex-col text-sm">
          {rides.map((r) => (
            <li key={r.id}>
              <Link
                href={`/rides/${r.id}`}
                className="flex min-h-11 flex-wrap items-center gap-x-2 underline-offset-4 hover:underline"
              >
                <span className="text-muted-foreground">
                  {formatFuzzyDate(r.rideOn, r.precision)}
                </span>
                <span>
                  {net.systemByCode.get(r.systemCode)?.nameZh}・{name(r.from)} → {name(r.to)}
                </span>
                <span className="text-xs text-muted-foreground">{r.stationCount} 站</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
