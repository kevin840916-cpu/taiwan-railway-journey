import type { Metadata } from "next";
import { FootprintsIcon } from "lucide-react";
import { Page, PageHeader } from "@/components/layout/page";
import { EmptyState } from "@/components/states/empty-state";

export const metadata: Metadata = { title: "我們的足跡" };

// Phase 1 頁面殼：只顯示如實的空白狀態，不放示範資料（CLAUDE.md §3）
export default function FootprintsPage() {
  return (
    <Page mode="memory">
      <PageHeader title="我們的足跡" description="兩人一起走過的車站、路線與年度回顧。" serif />
      <EmptyState
        icon={FootprintsIcon}
        title="足跡統計尚未開放"
        description="統計會依實際紀錄計算，不會先放假數字。開始記錄後（Phase 4 起）這裡才會出現數字，完整統計與年度回顧在 Phase 7。"
      />
    </Page>
  );
}
