import type { Metadata } from "next";
import { Suspense } from "react";
import { Page, PageHeader } from "@/components/layout/page";
import { getRailNetwork } from "@/data/rail/network";
import { siteChoices } from "@/features/rail/labels";
import { RecordVisitClient } from "@/features/records/record-visit-client";

export const metadata: Metadata = { title: "登記造訪" };

// 快速登記造訪（ROUTES §3、UI_SPEC §2）：?station=[code] 預填車站。
export default function RecordVisitPage({ searchParams }: PageProps<"/record/visit">) {
  return (
    <Page mode="explore">
      <PageHeader title="登記造訪" description="只要車站、日期與參與者，其他之後再補。" />
      <div className="max-w-xl px-4 pb-8 md:px-8">
        <Suspense fallback={<p className="text-sm text-muted-foreground">載入中…</p>}>
          <Content searchParams={searchParams} />
        </Suspense>
      </div>
    </Page>
  );
}

async function Content({ searchParams }: Pick<PageProps<"/record/visit">, "searchParams">) {
  const { station: raw } = await searchParams;
  const net = getRailNetwork();
  const st = typeof raw === "string" ? net.stationByCode.get(raw) : undefined;
  const station = st
    ? {
        code: st.code,
        nameZh: st.nameZh,
        systemName: net.systemByCode.get(st.system)!.nameZh,
        sites: st.sites.length > 1 ? siteChoices(st.sites) : [],
      }
    : null;
  // 只在需要選車站時才把車站清單傳給瀏覽器
  const stations = station
    ? []
    : net.stations.map((s) => ({
        code: s.code,
        nameZh: s.nameZh,
        nameEn: s.nameEn,
        systemName: net.systemByCode.get(s.system)!.nameZh,
        aliases: s.aliases ?? [],
      }));
  return <RecordVisitClient station={station} stations={stations} />;
}
