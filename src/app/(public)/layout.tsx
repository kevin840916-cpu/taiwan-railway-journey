import { TrainFrontIcon } from "lucide-react";

// 登入、邀請、等待頁的共用外框（UI_SPEC §10）：不顯示主要導覽。
export default function PublicLayout({ children }: LayoutProps<"/">) {
  return (
    <main
      data-mode="explore"
      className="flex min-h-dvh flex-col items-center justify-center bg-background px-4 py-10 pt-[max(2.5rem,env(safe-area-inset-top))]"
    >
      <div className="w-full max-w-sm space-y-6">
        <div className="space-y-2 text-center">
          <TrainFrontIcon aria-hidden="true" className="mx-auto size-10 text-primary" />
          <p className="font-serif text-2xl font-bold">我們的鐵道日記</p>
          <p className="text-sm text-muted-foreground">一站一故事，一起走遍台灣。</p>
        </div>
        {children}
      </div>
    </main>
  );
}
