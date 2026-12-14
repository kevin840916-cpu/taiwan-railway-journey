"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/states/error-state";

// 區塊錯誤：只說明發生什麼與可以做什麼，不顯示技術堆疊（UI_SPEC §0.3）
export default function AppError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <ErrorState
      action={
        <>
          <Button type="button" onClick={() => reset()}>
            重試
          </Button>
          <Button asChild variant="outline">
            <Link href="/map">回到探索地圖</Link>
          </Button>
        </>
      }
    />
  );
}
