import type { Metadata } from "next";
import { Suspense } from "react";
import { Page, PageHeader } from "@/components/layout/page";
import { getRailNetwork } from "@/data/rail/network";
import { RideForm } from "@/features/records/ride-form";

export const metadata: Metadata = { title: "新增乘車" };

// 新增區間乘車（ROUTES §3、UI_SPEC §2）：?system=&from=&to= 可預填（例如從路線頁進來）。
export default function RecordRidePage({ searchParams }: PageProps<"/record/ride">) {
  return (
    <Page mode="explore">
      <PageHeader
        title="新增乘車"
        description="記錄實際搭乘的區段；搭車經過的中途站只算「曾經過」。"
      />
      <div className="max-w-xl px-4 pb-8 md:px-8">
        <Suspense fallback={<p className="text-sm text-muted-foreground">載入中…</p>}>
          <Content searchParams={searchParams} />
        </Suspense>
      </div>
    </Page>
  );
}

async function Content({ searchParams }: Pick<PageProps<"/record/ride">, "searchParams">) {
  const sp = await searchParams;
  const net = getRailNetwork();
  const withSegments = new Set(net.segments.map((s) => s.system));
  const systems = net.systems
    .filter((s) => withSegments.has(s.code))
    .map((s) => ({ code: s.code, nameZh: s.nameZh }));
  const stations = net.stations
    .filter((s) => withSegments.has(s.system))
    .map((s) => ({
      code: s.code,
      system: s.system,
      nameZh: s.nameZh,
      nameEn: s.nameEn,
      systemName: net.systemByCode.get(s.system)!.nameZh,
      aliases: s.aliases ?? [],
    }));
  const edges = net.segments.map((s) => ({
    system: s.system,
    a: s.a,
    b: s.b,
    lengthM: s.lengthM,
  }));
  const str = (v: unknown) => (typeof v === "string" ? v : null);
  const system = str(sp.system) && withSegments.has(str(sp.system)!) ? str(sp.system) : null;
  const inSystem = (c: string | null) =>
    c && system && net.stationByCode.get(c)?.system === system ? c : null;
  return (
    <RideForm
      systems={systems}
      stations={stations}
      edges={edges}
      initial={{ system, from: inSystem(str(sp.from)), to: inSystem(str(sp.to)) }}
    />
  );
}
