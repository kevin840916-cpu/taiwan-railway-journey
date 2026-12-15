import type { Metadata } from "next";
import { Suspense } from "react";
import { getRailNetwork } from "@/data/rail/network";
import { buildMapData } from "@/features/map/map-data";
import { MapExplorer } from "@/features/map/map-explorer";
import { Page } from "@/components/layout/page";

export const metadata: Metadata = { title: "探索地圖" };

// 探索地圖（UI_SPEC §1，Phase 3A）：鐵道資料來自版控的靜態匯出（D-53）。
export default function MapPage() {
  const data = buildMapData(getRailNetwork());
  return (
    <Page mode="explore" className="pt-0 pr-0">
      {/* 讀取網址參數的部分在瀏覽器端呈現（useSearchParams 需要 Suspense） */}
      <Suspense
        fallback={
          <div className="flex h-dvh items-center justify-center text-sm text-muted-foreground">
            <h1 className="sr-only">探索地圖</h1>
            地圖載入中…
          </div>
        }
      >
        <MapExplorer data={data} />
      </Suspense>
    </Page>
  );
}
