import type { ReactNode } from "react";
import { TriangleAlertIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface ErrorStateProps {
  title?: string;
  /** 說明發生什麼、使用者能做什麼；不顯示技術堆疊（UI_SPEC §0.3） */
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function ErrorState({
  title = "暫時無法顯示這個頁面",
  description = "請稍後再試一次。如果持續發生，可以先回到探索地圖。",
  action,
  className,
}: ErrorStateProps) {
  return (
    <section
      role="alert"
      className={cn(
        "mx-auto flex w-full max-w-md flex-col items-center px-6 py-12 text-center",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="flex size-16 items-center justify-center rounded-full bg-brick/12 text-brick-strong"
      >
        <TriangleAlertIcon className="size-8" />
      </span>
      <h2 className="mt-4 text-lg font-bold">{title}</h2>
      <div className="mt-2 text-sm leading-relaxed text-muted-foreground">{description}</div>
      {action && <div className="mt-6 flex flex-wrap justify-center gap-2">{action}</div>}
    </section>
  );
}
