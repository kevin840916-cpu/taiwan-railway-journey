import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { UiMode } from "@/lib/navigation";
import { UserMenu } from "./user-menu";

interface PageProps {
  mode: UiMode;
  children: ReactNode;
  className?: string;
}

/**
 * 頁面容器：以 data-mode 切換探索／回憶模式的背景與語意色（globals.css）。
 */
export function Page({ mode, children, className }: PageProps) {
  return (
    <div
      data-mode={mode}
      className={cn(
        "flex flex-1 flex-col bg-background pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)]",
        className,
      )}
    >
      {children}
    </div>
  );
}

interface PageHeaderProps {
  title: string;
  description?: string;
  /** 回憶模式標題使用 Noto Serif TC（DESIGN_SYSTEM §3） */
  serif?: boolean;
  actions?: ReactNode;
}

/**
 * 頁首：標題、說明與右側動作；手機另顯示使用者選單（桌面在側邊導覽底部）。
 */
export function PageHeader({ title, description, serif, actions }: PageHeaderProps) {
  return (
    <header className="flex items-start gap-3 px-4 pt-4 pb-2 md:px-8 md:pt-8">
      <div className="min-w-0 flex-1">
        <h1 className={cn("text-2xl font-bold tracking-tight md:text-3xl", serif && "font-serif")}>
          {title}
        </h1>
        {description && (
          <p className="mt-1 text-sm text-muted-foreground md:text-base">{description}</p>
        )}
      </div>
      {actions}
      <div className="md:hidden">
        <UserMenu variant="header" />
      </div>
    </header>
  );
}
