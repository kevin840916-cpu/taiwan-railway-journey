import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Page, PageHeader } from "@/components/layout/page";
import { getRide } from "@/data/journal/records";
import { requireMember } from "@/data/journal/viewer";
import { getRailNetwork } from "@/data/rail/network";
import { formatFuzzyDate, fromStoredDate, parsePrecision } from "@/domain/journal/dates";
import { RideEditForm } from "@/features/records/ride-edit-form";

export const metadata: Metadata = { title: "乘車紀錄" };

// 單次乘車詳情與編輯（ROUTES §3）。看不到或不存在的紀錄一律 404（UI_SPEC §0.3）。
export default function RidePage({ params }: PageProps<"/rides/[rideId]">) {
  return (
    <Page mode="explore">
      <Suspense fallback={<p className="p-8 text-sm text-muted-foreground">載入中…</p>}>
        <Content params={params} />
      </Suspense>
    </Page>
  );
}

async function Content({ params }: Pick<PageProps<"/rides/[rideId]">, "params">) {
  const { rideId } = await params;
  await requireMember(`/rides/${rideId}`);
  const ride = await getRide(rideId);
  if (!ride) notFound();
  const net = getRailNetwork();
  const system = net.systemByCode.get(ride.systemCode);
  const name = (c: string) => net.stationByCode.get(c)?.nameZh ?? c;
  // 長度以靜態主資料計算（與統計同一份路段長度）；有估算或缺長度的路段時標示「約」
  const segs = new Map(
    net.segments
      .filter((s) => s.system === ride.systemCode)
      .flatMap((s) => [
        [`${s.a}>${s.b}`, s],
        [`${s.b}>${s.a}`, s],
      ]),
  );
  let lengthM = 0;
  let approximate = false;
  for (let i = 1; i < ride.path.length; i++) {
    const s = segs.get(`${ride.path[i - 1]}>${ride.path[i]}`);
    if (s?.lengthM == null) approximate = true;
    else {
      lengthM += s.lengthM;
      if (s.lengthSource !== "official") approximate = true;
    }
  }
  const from = ride.path[0]!;
  const to = ride.path.at(-1)!;

  return (
    <>
      <PageHeader
        title={`${name(from)} → ${name(to)}`}
        description={`${system?.nameZh ?? ""}・${formatFuzzyDate(ride.rideOn, ride.precision)}`}
      />
      <div className="max-w-xl space-y-5 px-4 pb-8 md:px-8">
        <section aria-labelledby="ride-path" className="space-y-2 text-sm">
          <h2 id="ride-path" className="font-medium">
            路徑：{ride.path.length} 站・{approximate ? "約 " : ""}
            {(lengthM / 1000).toFixed(1)} km
          </h2>
          <ol className="flex flex-wrap gap-x-1 gap-y-1">
            {ride.path.map((c, i) => (
              <li key={`${c}-${i}`}>
                <Link href={`/stations/${c}`} className="underline underline-offset-4">
                  {name(c)}
                </Link>
                {i < ride.path.length - 1 && <span aria-hidden="true"> → </span>}
              </li>
            ))}
          </ol>
          <p className="text-muted-foreground">
            {ride.visitCount > 0
              ? `隨這筆乘車登記了 ${ride.visitCount} 筆車站造訪。`
              : "沒有隨乘車登記造訪；上下車站與中途站都只算「曾經過」。"}
            路徑不能修改，要改請刪除後重新登記。
          </p>
        </section>
        <RideEditForm
          ride={{
            id: ride.id,
            date: fromStoredDate(ride.rideOn, parsePrecision(ride.precision) ?? "unknown"),
            participants: ride.participants,
            trainNo: ride.trainNo ?? "",
            trainType: ride.trainType ?? "",
            note: ride.note ?? "",
            deleted: ride.deleted,
          }}
        />
      </div>
    </>
  );
}
