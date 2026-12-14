import type { Metadata } from "next";
import { TrainTrackIcon } from "lucide-react";
import { Page, PageHeader } from "@/components/layout/page";
import { EmptyState } from "@/components/states/empty-state";

export const metadata: Metadata = { title: "鐵道路線" };

// Phase 1 頁面殼：只顯示如實的空白狀態，不放示範資料（CLAUDE.md §3）
export default function LinesPage() {
  return (
    <Page mode="explore">
      <PageHeader title="鐵道路線" description="依鐵道系統瀏覽路線、站序與完乘進度。" />
      <EmptyState
        icon={TrainTrackIcon}
        title="路線資料將於 Phase 2～3 建立"
        description="路線與站序會依官方資料來源匯入，不使用猜測的資料。完成後這裡會列出各鐵道系統與路線。"
      />
    </Page>
  );
}
