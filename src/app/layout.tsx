import type { Metadata, Viewport } from "next";
import { Inter, Noto_Sans_TC, Noto_Serif_TC } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

// 字體（DESIGN_SYSTEM §3）。字型檔在建置時下載並自行託管，執行時不連 Google。
// 中文字型檔很大，不預先載入（preload: false），避免拖慢首屏。
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const notoSansTC = Noto_Sans_TC({
  variable: "--font-noto-sans-tc",
  weight: ["400", "500", "700"],
  display: "swap",
  preload: false,
});

const notoSerifTC = Noto_Serif_TC({
  variable: "--font-noto-serif-tc",
  weight: ["500", "700"],
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  title: {
    default: "我們的鐵道日記",
    template: "%s｜我們的鐵道日記",
  },
  description: "一站一故事，一起走遍台灣。",
  applicationName: "我們的鐵道日記",
  // 私人網站：不讓搜尋引擎索引（SECURITY.md）
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // 讓內容延伸到瀏海與底部指示條區域，再以 env(safe-area-inset-*) 內縮
  viewportFit: "cover",
  themeColor: "#46624f",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="zh-Hant-TW"
      className={`${inter.variable} ${notoSansTC.variable} ${notoSerifTC.variable} h-full`}
    >
      <body className="min-h-full">
        <TooltipProvider>{children}</TooltipProvider>
        <Toaster position="top-center" />
      </body>
    </html>
  );
}
