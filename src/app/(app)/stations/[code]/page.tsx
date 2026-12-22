import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ChevronRight, MapIcon } from "lucide-react";
import { Page, PageHeader } from "@/components/layout/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CONFIDENCE_LABELS } from "@/data/rail/data-sources";
import { getRailNetwork, STATION_STATUS_LABELS } from "@/data/rail/network";
import { ALIAS_TYPE_LABELS } from "@/domain/rail/search";
import { labelOf, siteChoices, SITE_ROLE_LABELS } from "@/features/rail/labels";
import { CatsEmpty, SiteFacts, SourceList, StationSection } from "@/features/rail/station-sections";
import { StationRecords } from "./station-records";

export function generateStaticParams() {
  return getRailNetwork().stations.map((s) => ({ code: s.code }));
}

export async function generateMetadata({
  params,
}: PageProps<"/stations/[code]">): Promise<Metadata> {
  const { code } = await params;
  const net = getRailNetwork();
  const s = net.stationByCode.get(code);
  if (!s) return { title: "找不到車站" };
  return { title: `${s.nameZh}（${net.systemByCode.get(s.system)?.nameZh ?? s.system}）` };
}

// UI_SPEC §5：主資料為靜態頁面；「我們的紀錄」是私人資料，請求時才在 Suspense 內讀取（Phase 4）。
export default async function StationPage({ params }: PageProps<"/stations/[code]">) {
  const { code } = await params;
  const net = getRailNetwork();
  const station = net.stationByCode.get(code);
  if (!station) notFound();
  const system = net.systemByCode.get(station.system);
  const lineRefs = (net.linesByStation.get(code) ?? []).filter(
    (r, i, arr) => arr.findIndex((x) => x.line.code === r.line.code) === i,
  );
  const group = station.group ? net.groupByCode.get(station.group) : undefined;
  const confidence = CONFIDENCE_LABELS[station.confidence];
  return (
    <Page mode="explore">
      <PageHeader
        title={station.nameZh}
        description={[station.nameEn, system?.nameZh].filter(Boolean).join("・")}
        actions={
          <Button asChild variant="outline" className="hidden sm:inline-flex">
            <Link href={`/map?station=${code}`}>
              <MapIcon aria-hidden="true" />
              在地圖上查看
            </Link>
          </Button>
        }
      />
      <div className="flex flex-wrap items-center gap-2 px-4 pb-4 md:px-8">
        <Badge variant="outline">{STATION_STATUS_LABELS[station.status]}</Badge>
        {lineRefs.map((r) => (
          <Link
            key={r.line.code}
            href={`/lines/${r.line.system}/${r.line.code}`}
            className="inline-flex min-h-11 items-center rounded-md px-2 text-sm underline underline-offset-4"
          >
            {r.line.nameZh}
          </Link>
        ))}
        <Button asChild variant="outline" className="sm:hidden">
          <Link href={`/map?station=${code}`}>
            <MapIcon aria-hidden="true" />
            在地圖上查看
          </Link>
        </Button>
      </div>
      <div className="grid gap-4 px-4 pb-8 md:grid-cols-2 md:px-8">
        <StationSection id="basic" title="基本資料">
          <dl className="grid grid-cols-[6.5rem_1fr] gap-x-3 gap-y-2 text-sm">
            <dt className="text-muted-foreground">鐵道系統</dt>
            <dd>
              <Link href={`/lines/${station.system}`} className="underline underline-offset-4">
                {system?.nameZh ?? station.system}
              </Link>
            </dd>
            <dt className="text-muted-foreground">營運狀態</dt>
            <dd>{STATION_STATUS_LABELS[station.status]}</dd>
            <dt className="text-muted-foreground">資料可信度</dt>
            <dd>
              {confidence.label}
              <span className="block text-xs text-muted-foreground">{confidence.description}</span>
            </dd>
            <dt className="text-muted-foreground">其他名稱</dt>
            <dd>
              {station.aliases && station.aliases.length > 0 ? (
                <ul>
                  {station.aliases.map((a) => (
                    <li key={a.name}>
                      {a.name}
                      <span className="text-muted-foreground">（{ALIAS_TYPE_LABELS[a.type]}）</span>
                    </li>
                  ))}
                </ul>
              ) : (
                "目前沒有收錄"
              )}
            </dd>
          </dl>
        </StationSection>

        <StationSection id="sites" title="站址">
          {station.sites.map((site) => (
            <div key={site.key} className="flex flex-col gap-2">
              <SiteFacts site={site} />
              <Link
                href={`/stations/${code}/sites/${site.key}`}
                className="inline-flex min-h-11 items-center gap-1 self-start text-sm underline underline-offset-4"
              >
                {labelOf(SITE_ROLE_LABELS, site.role)}專屬頁
                <ChevronRight aria-hidden="true" className="size-4" />
              </Link>
            </div>
          ))}
        </StationSection>

        {group && (
          <StationSection id="group" title={`轉乘群組：${group.nameZh}`}>
            <p className="text-xs text-muted-foreground">
              不同鐵道系統的車站各自登記與解鎖，這裡只是一起顯示。
            </p>
            <ul className="flex flex-col">
              {group.stations
                .filter((c) => c !== code)
                .map((c) => {
                  const s = net.stationByCode.get(c);
                  if (!s) return null;
                  return (
                    <li key={c}>
                      <Link
                        href={`/stations/${c}`}
                        className="inline-flex min-h-11 items-center gap-1 text-sm underline underline-offset-4"
                      >
                        {net.systemByCode.get(s.system)?.nameZh}・{s.nameZh}
                      </Link>
                    </li>
                  );
                })}
            </ul>
          </StationSection>
        )}

        <StationSection id="records" title="我們的紀錄">
          <Suspense fallback={<p className="text-sm text-muted-foreground">載入紀錄中…</p>}>
            <StationRecords
              code={code}
              siteLabels={new Map(siteChoices(station.sites).map((s) => [s.key, s.label]))}
            />
          </Suspense>
        </StationSection>

        <StationSection id="cats" title="貓咪">
          <CatsEmpty />
        </StationSection>

        <StationSection id="sources" title="資料來源">
          <SourceList codes={station.sources} />
          <Link
            href="/settings/data/sources"
            className="inline-flex min-h-11 items-center self-start text-sm underline underline-offset-4"
          >
            資料來源與授權
          </Link>
        </StationSection>
      </div>
    </Page>
  );
}
