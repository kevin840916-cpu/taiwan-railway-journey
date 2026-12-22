import { Suspense, type ReactNode } from "react";
import { BottomNav, BottomNavLive } from "./bottom-nav";
import { RecordFab } from "./record-menu";
import { SideNav, SideNavLive } from "./side-nav";

/**
 * 應用程式外框：跳至主要內容連結、側邊導覽（≥ md）、主要內容、底部導覽（< md）。
 * 手機底部預留導覽列＋安全區域高度，避免內容被遮住。
 */
export function AppShell({ children, deferNav }: { children: ReactNode; deferNav?: boolean }) {
  // deferNav：網址含建置時無法列出的參數時，usePathname 會暫停；只在這種頁面包 Suspense，
  // 等待期間先畫不標示目前位置的導覽。其他頁面直接繪製，避免替換時閃爍。
  const side = deferNav ? (
    <Suspense fallback={<SideNav pathname="" />}>
      <SideNavLive />
    </Suspense>
  ) : (
    <SideNavLive />
  );
  const bottom = deferNav ? (
    <Suspense fallback={<BottomNav pathname="" />}>
      <BottomNavLive />
    </Suspense>
  ) : (
    <BottomNavLive />
  );
  return (
    <div className="flex min-h-dvh">
      <a
        href="#main-content"
        className="sr-only z-50 rounded-md bg-primary px-4 py-3 text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        跳至主要內容
      </a>
      {side}
      <main
        id="main-content"
        tabIndex={-1}
        className="flex min-w-0 flex-1 flex-col pb-[calc(var(--bottom-nav-height)+max(12px,env(safe-area-inset-bottom)))] focus:outline-none md:pb-0"
      >
        {children}
      </main>
      <RecordFab />
      {bottom}
    </div>
  );
}
