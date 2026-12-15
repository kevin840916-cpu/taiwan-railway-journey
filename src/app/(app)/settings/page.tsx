import type { Metadata } from "next";
import Link from "next/link";
import { SettingsIcon } from "lucide-react";
import { Page, PageHeader } from "@/components/layout/page";
import { EmptyState } from "@/components/states/empty-state";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "設定" };

// Phase 1 頁面殼：只顯示如實的空白狀態，不放示範資料（CLAUDE.md §3）
export default function SettingsPage() {
  return (
    <Page mode="explore">
      <PageHeader title="設定" description="帳號、共享空間與資料管理。" />
      <EmptyState
        icon={SettingsIcon}
        title="設定尚未開放"
        description="帳號、邀請另一半加入共享空間等功能將於 Phase 4 提供；資料匯出與備份在 Phase 7。"
        action={
          <Button asChild variant="outline">
            <Link href="/settings/data/sources">鐵道資料來源與授權</Link>
          </Button>
        }
      />
    </Page>
  );
}
