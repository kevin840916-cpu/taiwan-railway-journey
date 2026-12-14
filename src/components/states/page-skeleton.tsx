import { Skeleton } from "@/components/ui/skeleton";

/**
 * 頁面載入骨架：與 PageHeader＋內容卡片的版型同構（UI_SPEC §0.3）。
 */
export function PageSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-1 flex-col gap-6 px-4 pt-4 md:px-8 md:pt-8"
    >
      <span className="sr-only">載入中…</span>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-64 max-w-full" />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Skeleton className="h-32" />
        <Skeleton className="h-32" />
        <Skeleton className="h-32 md:col-span-2" />
      </div>
    </div>
  );
}
