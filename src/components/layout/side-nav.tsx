"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { PanelLeftCloseIcon, PanelLeftOpenIcon, TrainFrontIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { PRIMARY_NAV, isNavActive } from "@/lib/navigation";
import { RecordSidebarButton } from "./record-menu";
import { UserMenu } from "./user-menu";

const STORAGE_KEY = "nav:side-collapsed";
const CHANGE_EVENT = "nav:side-collapsed-change";

// 收合偏好只存在這台裝置的瀏覽器（非私人資料）。以 useSyncExternalStore 讀取，
// 伺服器端與首次水合一律視為「展開」，避免水合不一致。
function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false; // 瀏覽器禁止 localStorage 時維持預設展開
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

function writeCollapsed(value: boolean) {
  try {
    window.localStorage.setItem(STORAGE_KEY, value ? "1" : "0");
  } catch {
    // 忽略：無法保存偏好時本次仍不切換，避免狀態與儲存不一致
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/**
 * 側邊導覽（≥ 768px）。
 * - md（平板）：固定收合為 72px 圖示列。
 * - lg（桌面）：預設展開 240px，可收合為 72px。
 */
// 動態網址（例如 /visits/[visitId]）無法預先繪製網址資料，外框以 Suspense 包住，
// 等待期間先畫不標示目前位置的導覽（pathname = ""）。
export function SideNavLive() {
  return <SideNav pathname={usePathname()} />;
}

export function SideNav({ pathname }: { pathname: string }) {
  const collapsed = useSyncExternalStore(subscribe, readCollapsed, () => false);

  function toggle() {
    writeCollapsed(!collapsed);
  }

  // expanded 只在 lg 以上生效；md 永遠是收合列
  const expanded = !collapsed;

  return (
    <nav
      aria-label="主要導覽"
      data-expanded={expanded}
      className={cn(
        "sticky top-0 hidden h-dvh shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground md:flex",
        "w-18 pl-[env(safe-area-inset-left)]",
        expanded && "lg:w-60",
      )}
    >
      <div className="flex h-16 items-center gap-2 px-3.5">
        <span
          aria-hidden="true"
          className="flex size-11 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground"
        >
          <TrainFrontIcon className="size-6" />
        </span>
        <span
          className={cn(
            "hidden font-serif text-lg font-bold whitespace-nowrap",
            expanded && "lg:inline",
          )}
        >
          我們的鐵道日記
        </span>
      </div>

      <div className="flex flex-col px-3.5 pt-2">
        <RecordSidebarButton expanded={expanded} />
      </div>

      <ul className="flex flex-1 flex-col gap-1 px-3.5 py-2">
        {PRIMARY_NAV.map((item) => {
          const active = isNavActive(pathname, item.href);
          const Icon = item.icon;
          const link = (
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-11 items-center gap-3 rounded-md px-2.5 text-sm font-medium transition-colors",
                active
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-sidebar-accent hover:text-foreground",
              )}
            >
              <Icon
                aria-hidden="true"
                className="size-6 shrink-0"
                strokeWidth={active ? 2.25 : 1.75}
              />
              {/* 收合時文字視覺隱藏但保留給螢幕閱讀器 */}
              <span className={cn("sr-only whitespace-nowrap", expanded && "lg:not-sr-only")}>
                {item.label}
              </span>
            </Link>
          );
          return (
            <li key={item.href}>
              <Tooltip>
                <TooltipTrigger asChild>{link}</TooltipTrigger>
                <TooltipContent side="right" className={cn(expanded && "lg:hidden")}>
                  {item.label}
                </TooltipContent>
              </Tooltip>
            </li>
          );
        })}
      </ul>

      <div className="flex flex-col gap-1 border-t px-3.5 py-3">
        <UserMenu variant="sidebar" expanded={expanded} />
        <Button
          type="button"
          variant="ghost"
          onClick={toggle}
          aria-pressed={collapsed}
          className="hidden justify-start gap-3 px-2.5 text-muted-foreground lg:flex"
        >
          {expanded ? (
            <PanelLeftCloseIcon aria-hidden="true" className="size-6" />
          ) : (
            <PanelLeftOpenIcon aria-hidden="true" className="size-6" />
          )}
          <span className={cn("sr-only", expanded && "lg:not-sr-only")}>收合導覽列</span>
        </Button>
      </div>
    </nav>
  );
}
