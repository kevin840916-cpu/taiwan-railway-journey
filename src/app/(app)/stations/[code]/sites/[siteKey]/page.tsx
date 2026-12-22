import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, MapIcon } from "lucide-react";
import { Page, PageHeader } from "@/components/layout/page";
import { Button } from "@/components/ui/button";
import { getRailNetwork } from "@/data/rail/network";
import { labelOf, SITE_ROLE_LABELS } from "@/features/rail/labels";
import { LockedRecords, SiteFacts, StationSection } from "@/features/rail/station-sections";

export function generateStaticParams() {
  return getRailNetwork().stations.flatMap((s) =>
    s.sites.map((site) => ({ code: s.code, siteKey: site.key })),
  );
}

function lookup(code: string, siteKey: string) {
  const station = getRailNetwork().stationByCode.get(code);
  const site = station?.sites.find((x) => x.key === siteKey);
  return station && site ? { station, site } : null;
}

export async function generateMetadata({
  params,
}: PageProps<"/stations/[code]/sites/[siteKey]">): Promise<Metadata> {
  const { code, siteKey } = await params;
  const found = lookup(code, siteKey);
  return {
    title: found
      ? `${found.station.nameZh}・${labelOf(SITE_ROLE_LABELS, found.site.role)}`
      : "找不到站址",
  };
}

// 站址專屬頁（BR-30～33：身分與站址分離）。目前每站只有現行站址；歷史站址待考證後收錄。
export default async function SitePage({ params }: PageProps<"/stations/[code]/sites/[siteKey]">) {
  const { code, siteKey } = await params;
  const found = lookup(code, siteKey);
  if (!found) notFound();
  const { station, site } = found;
  const roleLabel = labelOf(SITE_ROLE_LABELS, site.role);
  return (
    <Page mode="explore">
      <div className="px-4 pt-4 md:px-8">
        <Link
          href={`/stations/${code}`}
          className="inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          <ChevronLeft aria-hidden="true" className="size-4" />
          {station.nameZh}
        </Link>
      </div>
      <PageHeader title={`${station.nameZh}・${roleLabel}`} description={site.label ?? undefined} />
      <div className="grid gap-4 px-4 pb-8 md:grid-cols-2 md:px-8">
        <StationSection id="site" title="站址資料">
          <SiteFacts site={site} />
          {site.lat !== null && (
            <Button asChild variant="outline" className="self-start">
              <Link href={`/map?station=${code}`}>
                <MapIcon aria-hidden="true" />
                在地圖上查看
              </Link>
            </Button>
          )}
        </StationSection>
        <StationSection id="site-records" title="在此站址的紀錄">
          <LockedRecords stationCode={code} />
        </StationSection>
      </div>
    </Page>
  );
}
