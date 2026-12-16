"use client";
// /record/visit：選車站（或由 ?station= 預填）後顯示快速登記表單。
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useViewer } from "@/features/auth/viewer-context";
import { QuickVisitForm, type VisitStation } from "./quick-visit-form";
import { StationPicker, type PickableStation } from "./station-picker";

export function RecordVisitClient({
  station,
  stations,
}: {
  station: VisitStation | null;
  stations: PickableStation[];
}) {
  const router = useRouter();
  const viewer = useViewer();
  if (!viewer) return null;
  if (!station) {
    return (
      <StationPicker
        stations={stations}
        label="要登記哪一座車站？"
        onPick={(code) => router.push(`/record/visit?station=${code}`)}
      />
    );
  }
  return (
    <div className="space-y-4">
      <QuickVisitForm
        key={station.code}
        station={station}
        members={viewer.members}
        me={viewer.userId}
        onDone={() => router.push(`/stations/${station.code}#records`)}
      />
      <Link
        href="/record/visit"
        className="inline-flex min-h-11 items-center text-sm underline underline-offset-4"
      >
        換一座車站
      </Link>
    </div>
  );
}
