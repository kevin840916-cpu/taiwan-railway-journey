import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Page, PageHeader } from "@/components/layout/page";
import { Badge } from "@/components/ui/badge";
import { getRailNetwork, SYSTEM_TYPE_LABELS } from "@/data/rail/network";

export const metadata: Metadata = { title: "鐵道路線" };

// 驗收 3-5：系統分組卡片。數字全部由匯出資料計算（CLAUDE.md §3 不硬編碼）。
// 車站造訪率、路段完乘率需要造訪紀錄，Phase 4 才顯示；這裡不放 0% 假進度。
export default function LinesPage() {
  const net = getRailNetwork();
  const systems = [...net.systems].sort((a, b) => a.sortOrder - b.sortOrder);
  return (
    <Page mode="explore">
      <PageHeader
        title="鐵道路線"
        description="依鐵道系統瀏覽路線與站序。造訪率與完乘率會在登入與紀錄功能上線後（Phase 4）顯示。"
      />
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
