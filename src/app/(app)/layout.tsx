import { AppShell } from "@/components/layout/app-shell";

// 登入後的主要區域。Phase 4 起在此加上登入與共享空間成員檢查（ROUTES.md）。
export default function AppLayout({ children }: LayoutProps<"/">) {
  return <AppShell>{children}</AppShell>;
}
