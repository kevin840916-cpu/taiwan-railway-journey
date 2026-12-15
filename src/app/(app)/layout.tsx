import { Suspense } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { getViewerSummary } from "@/data/journal/viewer-summary";
import { ViewerProvider } from "@/features/auth/viewer-context";

// 登入後的主要區域（ROUTES §2）。proxy.ts 已擋下未登入者；這裡再確認共享空間成員資格，
// 不是成員就導向 /waiting。成員資料以 Promise 傳下去，不阻擋頁面其他部分的繪製。
export default function AppLayout({ children }: LayoutProps<"/">) {
  const viewer = getViewerSummary();
  return (
    <ViewerProvider viewer={viewer}>
      <AppShell>{children}</AppShell>
      <Suspense fallback={null}>
        <MemberGate viewer={viewer} />
      </Suspense>
    </ViewerProvider>
  );
}

async function MemberGate({ viewer }: { viewer: Promise<unknown> }) {
  await viewer; // 不是成員時 requireMember() 會導向
  return null;
}
