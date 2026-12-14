import type { Metadata } from "next";
import { MapIcon } from "lucide-react";
import { Page, PageHeader } from "@/components/layout/page";
import { EmptyState } from "@/components/states/empty-state";

export const metadata: Metadata = { title: "探索地圖" };

// Phase 1 頁面殼：只顯示如實的空白狀態，不放示範資料（CLAUDE.md §3）
export default function MapPage() {
  return (
    <Page mode="explore">
      <PageHeader title="探索地圖" description="在地圖上探索全台鐵道車站與路線。" />
      <EmptyState
        icon={MapIcon}
        title="地圖將於 Phase 3 開放"
        description="鐵道主資料要先在 Phase 2 匯入並審核，地圖才會顯示車站與路線。目前不放任何示範資料。"
      />
    </Page>
  );
}
