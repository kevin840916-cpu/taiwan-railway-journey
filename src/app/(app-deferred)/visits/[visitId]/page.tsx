import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Page, PageHeader } from "@/components/layout/page";
import { getVisit, stationCodeOf } from "@/data/journal/records";
import { requireMember } from "@/data/journal/viewer";
import { getRailNetwork } from "@/data/rail/network";
import { parsePrecision, fromStoredDate, formatFuzzyDate } from "@/domain/journal/dates";
import { ARRIVAL_MODES, type ArrivalMode } from "@/domain/journal/arrival";
import { siteChoices } from "@/features/rail/labels";
import { VisitEditForm } from "@/features/records/visit-edit-form";

export const metadata: Metadata = { title: "造訪紀錄" };

// 單次造訪詳情與編輯（ROUTES §3）。看不到或不存在的紀錄一律 404（UI_SPEC §0.3）。
export default function VisitPage({ params }: PageProps<"/visits/[visitId]">) {
  return (
    <Page mode="explore">
      <Suspense fallback={<p className="p-8 text-sm text-muted-foreground">載入中…</p>}>
        <Content params={params} />
      </Suspense>
    </Page>
  );
}

async function Content({ params }: Pick<PageProps<"/visits/[visitId]">, "params">) {
  const { visitId } = await params;
  await requireMember(`/visits/${visitId}`);
  const visit = await getVisit(visitId);
  if (!visit) notFound();
  const code = await stationCodeOf(visit.stationId);
  const net = getRailNetwork();
  const station = code ? net.stationByCode.get(code) : undefined;
  if (!station) notFound();
  const systemName = net.systemByCode.get(station.system)?.nameZh ?? "";
  const mode = ARRIVAL_MODES.includes(visit.arrivalMode as ArrivalMode)
    ? (visit.arrivalMode as ArrivalMode)
    : null;

  return (
    <>
      <PageHeader
        title={`${station.nameZh}站 造訪`}
        description={`${systemName}・${formatFuzzyDate(visit.visitedOn, visit.precision)}`}
      />
      <div className="max-w-xl space-y-4 px-4 pb-8 md:px-8">
        <p className="flex flex-wrap gap-x-4 text-sm">
          <Link href={`/stations/${station.code}#records`} className="underline underline-offset-4">
            回到車站頁
          </Link>
          {visit.rideId && (
            <Link href={`/rides/${visit.rideId}`} className="underline underline-offset-4">
              這筆造訪隨乘車登記，查看乘車
            </Link>
          )}
        </p>
        <VisitEditForm
          visit={{
            id: visit.id,
            date: fromStoredDate(visit.visitedOn, parsePrecision(visit.precision) ?? "unknown"),
            participants: visit.participants,
            siteKey: visit.siteKey,
            arrivalMode: mode,
            note: visit.note ?? "",
            deleted: visit.deleted,
          }}
          sites={station.sites.length > 1 ? siteChoices(station.sites) : []}
        />
      </div>
    </>
  );
}
