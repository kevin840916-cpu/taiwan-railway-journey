import { AppFrame } from "./app-frame";

// 登入後的主要區域（ROUTES §2）。網址參數都能在建置時列出（generateStaticParams），導覽列直接繪製。
export default function AppLayout({ children }: LayoutProps<"/">) {
  return <AppFrame>{children}</AppFrame>;
}
