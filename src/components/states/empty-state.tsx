import { useId, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description?: ReactNode;
  /** 至多一個主要行動（UI_SPEC §0.3） */
  action?: ReactNode;
  className?: string;
}

/**
 * 空白狀態：圖示＋一句說明＋（選填）一個主要行動。
 * 不得以假資料填充畫面。
 */
export function EmptyState({ icon: Icon, title, description, action, className }: EmptyStateProps) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className={cn(
        "mx-auto flex w-full max-w-md flex-col items-center px-6 py-12 text-center",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="flex size-20 items-center justify-center rounded-full border-2 border-dashed border-line bg-surface text-primary"
      >
        <Icon className="size-9" strokeWidth={1.5} />
      </span>
      <h2 id={titleId} className="mt-5 text-lg font-bold">
        {title}
      </h2>
      {description && (
        <div className="mt-2 text-sm leading-relaxed text-muted-foreground">{description}</div>
      )}
      {action && <div className="mt-6">{action}</div>}
    </section>
  );
}
