import type { Metadata } from "next";
import { SparklesIcon } from "lucide-react";
import { Page, PageHeader } from "@/components/layout/page";
import { EmptyState } from "@/components/states/empty-state";

export const metadata: Metadata = { title: "生活圖鑑" };

// Phase 1 頁面殼：只顯示如實的空白狀態，不放示範資料（CLAUDE.md §3）
export default function LifePage() {
  return (
    <Page mode="memory">
      <PageHeader
        title="生活圖鑑"
        description="美食、課程、手作、鐵道護照、願望清單與鐵道貓咪都收在這裡。"
        serif
      />
      <EmptyState
        icon={SparklesIcon}
        title="生活圖鑑尚未開放"
        description="生活紀錄與鐵道貓咪將於 Phase 5 開放，鐵道護照與願望清單將於 Phase 6 開放。"
      />
    </Page>
  );
}
