"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { PRIMARY_NAV, isNavActive } from "@/lib/navigation";

/**
 * 手機底部五格導覽（< 768px）。每格 ≥ 44×44px，圖示＋文字，
 * 底部加上安全區域內距（DESIGN_SYSTEM §5）。
 */
// 動態網址（例如 /visits/[visitId]）無法預先繪製網址資料，外框以 Suspense 包住，
// 等待期間先畫不標示目前位置的導覽（pathname = ""）。
export function BottomNavLive() {
  return <BottomNav pathname={usePathname()} />;
}

export function BottomNav({ pathname }: { pathname: string }) {
  return (
    <nav
      aria-label="主要導覽"
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-surface/95 pb-[max(12px,env(safe-area-inset-bottom))] backdrop-blur-sm md:hidden"
    >
      <ul className="mx-auto grid h-(--bottom-nav-height) max-w-xl grid-cols-5 px-[env(safe-area-inset-left)]">
        {PRIMARY_NAV.map((item) => {
          const active = isNavActive(pathname, item.href);
          const Icon = item.icon;
          return (
            <li key={item.href} className="flex">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-11 min-w-11 flex-1 flex-col items-center justify-center gap-1 rounded-md text-nav font-medium transition-colors",
                  active ? "text-primary" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "flex h-7 w-12 items-center justify-center rounded-full transition-colors",
                    active && "bg-primary/12",
                  )}
                >
                  <Icon className="size-6" strokeWidth={active ? 2.25 : 1.75} />
                </span>
                <span>{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
