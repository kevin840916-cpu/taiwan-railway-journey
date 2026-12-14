import Link from "next/link";
import { CompassIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/states/empty-state";

// 找不到頁面與權限不足一律顯示此頁，不洩漏資源是否存在（UI_SPEC §0.3）
export default function NotFound() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas">
      <EmptyState
        icon={CompassIcon}
        title="找不到這一站"
        description="這個頁面不存在，或你沒有檢視的權限。"
        action={
          <Button asChild>
            <Link href="/map">回到探索地圖</Link>
          </Button>
        }
      />
    </main>
  );
}
