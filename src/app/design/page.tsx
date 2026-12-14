import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { InboxIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState } from "@/components/states/empty-state";
import { ErrorState } from "@/components/states/error-state";
import { PageSkeleton } from "@/components/states/page-skeleton";
import {
  STATION_STATUS_LABEL,
  StationStatusBadge,
  type StationStatus,
} from "@/components/station/station-status-badge";

export const metadata: Metadata = { title: "Design System" };

// Design System 展示頁：只在開發環境提供（ROADMAP Phase 1），正式建置回 404。
// 色票以 Token 類別呈現，不寫死色碼。
const SWATCHES = [
  ["bg-forest", "Primary 森林綠"],
  ["bg-canvas", "Canvas 手帳米白"],
  ["bg-surface", "Surface 暖白紙張"],
  ["bg-brick", "Accent 復古磚紅"],
  ["bg-gold", "Collectible 車票古金"],
  ["bg-rail", "Rail 鐵道霧藍"],
  ["bg-ink", "Text 墨綠黑"],
  ["bg-stone", "Muted 岩石灰綠"],
  ["bg-line", "Border 紙張分隔線"],
] as const;

const TEXT_STRONG = [
  ["text-stone-strong", "muted-strong 說明文字"],
  ["text-brick-strong", "accent-strong 磚紅文字"],
  ["text-rail-strong", "rail-strong 鐵道霧藍文字"],
  ["text-gold-strong", "collectible-strong 印章日期"],
  ["text-status-unlocked-strong", "unlocked-strong 已解鎖"],
] as const;

const STATUSES = Object.keys(STATION_STATUS_LABEL) as StationStatus[];

export default function DesignPage() {
  if (process.env.NODE_ENV === "production") notFound();

  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-12 px-4 py-8 md:px-8">
      <header>
        <h1 className="text-3xl font-bold">Design System</h1>
        <p className="mt-1 text-muted-foreground">僅開發環境可見。規格見 docs/DESIGN_SYSTEM.md。</p>
      </header>

      <section aria-labelledby="sec-color" className="flex flex-col gap-4">
        <h2 id="sec-color" className="text-xl font-bold">
          品牌色
        </h2>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
          {SWATCHES.map(([cls, name]) => (
            <li key={cls} className="overflow-hidden rounded-md border">
              <div className={`h-16 ${cls}`} />
              <p className="px-2 py-1.5 text-sm">{name}</p>
            </li>
          ))}
        </ul>
        <ul className="flex flex-col gap-1">
          {TEXT_STRONG.map(([cls, name]) => (
            <li key={cls} className={cls}>
              {name}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="sec-status" className="flex flex-col gap-4">
        <h2 id="sec-status" className="text-xl font-bold">
          車站狀態（圖示＋文字）
        </h2>
        <div className="flex flex-wrap gap-2">
          {STATUSES.map((s) => (
            <StationStatusBadge key={s} status={s} />
          ))}
        </div>
      </section>

      <section aria-labelledby="sec-type" className="flex flex-col gap-2">
        <h2 id="sec-type" className="text-xl font-bold">
          字體
        </h2>
        <p className="text-base">Noto Sans TC：一站一故事，一起走遍台灣。</p>
        <p className="font-serif text-2xl font-bold">Noto Serif TC：平溪線的午後</p>
        <p className="font-num text-stat font-bold tabular-nums">
          Inter 0123456789 km %（字樣範例，非統計）
        </p>
      </section>

      <section aria-labelledby="sec-btn" className="flex flex-col gap-4">
        <h2 id="sec-btn" className="text-xl font-bold">
          按鈕與表單
        </h2>
        <div className="flex flex-wrap gap-2">
          <Button>主要按鈕</Button>
          <Button variant="outline">次要按鈕</Button>
          <Button variant="secondary">米白按鈕</Button>
          <Button variant="ghost">文字按鈕</Button>
          <Button variant="destructive">刪除</Button>
          <Button disabled>停用</Button>
        </div>
        <div className="grid max-w-md gap-4">
          <div className="grid gap-2">
            <Label htmlFor="demo-name">車站名稱</Label>
            <Input id="demo-name" placeholder="輸入站名" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="demo-note">心得</Label>
            <Textarea id="demo-note" placeholder="寫下這一站的故事" />
          </div>
          <Label className="flex min-h-11 items-center gap-3">
            <Checkbox /> 兩人一起
          </Label>
          <Label className="flex min-h-11 items-center gap-3">
            <Switch /> 加入願望清單
          </Label>
        </div>
        <div className="flex gap-2">
          <Badge>標籤</Badge>
          <Badge variant="secondary">次要</Badge>
          <Badge variant="outline">外框</Badge>
        </div>
      </section>

      <section aria-labelledby="sec-mode" className="grid gap-4 md:grid-cols-2">
        <h2 id="sec-mode" className="text-xl font-bold md:col-span-2">
          兩種模式
        </h2>
        <div data-mode="explore" className="rounded-lg border bg-background p-4">
          <Card>
            <CardHeader>
              <CardTitle>探索模式</CardTitle>
              <CardDescription>現代地圖工具：簡潔、快速。</CardDescription>
            </CardHeader>
            <CardContent>暖白底、低裝飾。</CardContent>
          </Card>
        </div>
        <div data-mode="memory" className="rounded-lg border bg-background p-4">
          <Card className="shadow-polaroid">
            <CardHeader>
              <CardTitle className="font-serif">回憶模式</CardTitle>
              <CardDescription>日系旅行手帳：米白紙張。</CardDescription>
            </CardHeader>
            <CardContent>手帳米白底、拍立得陰影。</CardContent>
          </Card>
        </div>
      </section>

      <section aria-labelledby="sec-state" className="flex flex-col gap-4">
        <h2 id="sec-state" className="text-xl font-bold">
          共通狀態
        </h2>
        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-lg border">
            <EmptyState icon={InboxIcon} title="空白狀態" description="一句說明＋一個主要行動。" />
          </div>
          <div className="rounded-lg border">
            <ErrorState />
          </div>
          <div className="rounded-lg border pb-4">
            <PageSkeleton />
          </div>
        </div>
      </section>
    </main>
  );
}
