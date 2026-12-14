import type { Metadata } from "next";
import { BookOpenIcon } from "lucide-react";
import { Page, PageHeader } from "@/components/layout/page";
import { EmptyState } from "@/components/states/empty-state";

export const metadata: Metadata = { title: "旅行日誌" };

// Phase 1 頁面殼：只顯示如實的空白狀態，不放示範資料（CLAUDE.md §3）
export default function TripsPage() {
  return (
    <Page mode="memory">
      <PageHeader
        title="旅行日誌"
        description="把每一趟旅行的車站、乘車與生活點滴收進手帳。"
        serif
      />
      <EmptyState
        icon={BookOpenIcon}
        title="還沒有旅行紀錄"
        description="旅行日誌將於 Phase 5 開放。登入與共享空間（Phase 4）完成後，就能開始記錄第一趟旅行。"
      />
    </Page>
  );
}
