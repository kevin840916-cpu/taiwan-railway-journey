import { AppFrame } from "../(app)/app-frame";

// 單筆紀錄頁（/visits/[visitId]、/rides/[rideId]）：網址中的 ID 建置時無法列出，
// usePathname 在預先繪製時會暫停，所以只有這個群組的導覽列放在 Suspense 內（見 AppShell deferNav）。
// 其他頁面不包 Suspense，避免導覽列先畫替代版本再替換造成閃爍。
export default function DeferredAppLayout({ children }: LayoutProps<"/">) {
  return <AppFrame deferNav>{children}</AppFrame>;
}
