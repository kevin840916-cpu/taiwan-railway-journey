import type { ReactNode } from "react";
import Link from "next/link";
import { Cat, LockKeyhole } from "lucide-react";
import { CONFIDENCE_LABELS, listDataSources } from "@/data/rail/data-sources";
import type { StationSite } from "@/data/rail/network";
import {
  ACCESS_LABELS,
  labelOf,
  LOCATION_PRECISION_LABELS,
  PRESERVATION_LABELS,
  SITE_ROLE_LABELS,
} from "./labels";

/** 車站頁的區塊外框：標題＋內容，手機單欄、桌面由頁面排成兩欄 */
export function StationSection({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-3 rounded-md bg-card p-4 ring-1 ring-foreground/10"
    >
      <h2 id={id} className="text-base font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** 站址欄位（車站頁與站址頁共用） */
export function SiteFacts({ site }: { site: StationSite }) {
  const confidence = CONFIDENCE_LABELS[site.confidence];
  return (
    <dl className="grid grid-cols-[6.5rem_1fr] gap-x-3 gap-y-2 text-sm">
      <dt className="text-muted-foreground">站址類型</dt>
      <dd>{labelOf(SITE_ROLE_LABELS, site.role)}</dd>
      <dt className="text-muted-foreground">地址</dt>
      <dd>{site.address ?? "資料來源未提供"}</dd>
      <dt className="text-muted-foreground">座標</dt>
      <dd>
        {site.lat !== null && site.lon !== null ? (
          <span className="font-mono">
            {site.lat.toFixed(5)}, {site.lon.toFixed(5)}
          </span>
        ) : (
          "位置不明"
        )}
        <span className="text-muted-foreground">
          （{labelOf(LOCATION_PRECISION_LABELS, site.precision)}）
        </span>
      </dd>
      <dt className="text-muted-foreground">保存狀態</dt>
      <dd>{labelOf(PRESERVATION_LABELS, site.preservation)}</dd>
      <dt className="text-muted-foreground">可否造訪</dt>
      <dd>{labelOf(ACCESS_LABELS, site.access)}</dd>
      <dt className="text-muted-foreground">站址可信度</dt>
      <dd>
        {confidence.label}
        <span className="block text-xs text-muted-foreground">{confidence.description}</span>
      </dd>
    </dl>
  );
}

/** 站址頁的紀錄區塊：造訪紀錄集中在車站頁（含站址標示）；生活體驗與照片於 Phase 5 開放 */
export function LockedRecords({ stationCode }: { stationCode: string }) {
  return (
    <p className="flex gap-2 text-sm text-muted-foreground">
      <LockKeyhole aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span>
        此站址的造訪紀錄列在
        <Link
          href={`/stations/${stationCode}#records`}
          className="mx-1 underline underline-offset-4"
        >
          車站頁「我們的紀錄」
        </Link>
        （會標示站址）。生活體驗與照片於 Phase 5 開放。
      </span>
    </p>
  );
}

/** 貓咪區塊空白狀態（UI_SPEC §5-7、BR-110 動物友善原則） */
export function CatsEmpty() {
  return (
    <div className="flex flex-col gap-2 text-sm">
      <p className="flex gap-2">
        <Cat aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
        <span>這裡還沒有貓咪相遇紀錄。記錄功能會在 Phase 5 開放。</span>
      </p>
      <p className="text-xs text-muted-foreground">
        遇見貓咪時請保持距離、不打擾、不擅自餵食。貓咪紀錄不影響車站解鎖與完成率。
      </p>
    </div>
  );
}

/** 資料來源：依匯出資料的來源代碼對應授權頁的名稱 */
export function SourceList({ codes }: { codes: string[] }) {
  const byCode = new Map(listDataSources().map((s) => [s.code, s]));
  return (
    <ul className="flex flex-col gap-1 text-sm">
      {codes.map((c) => {
        const s = byCode.get(c);
        return (
          <li key={c}>
            {s?.name ?? c}
            {s?.attributionText && (
              <span className="block text-xs text-muted-foreground">{s.attributionText}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
