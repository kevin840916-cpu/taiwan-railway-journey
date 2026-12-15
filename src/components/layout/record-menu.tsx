"use client";
// 全域「＋ 紀錄」選單（UI_SPEC §0.1、D-37）：手機是底部導覽上方右側的浮動按鈕，
// 平板與桌面放在側邊導覽頂端（頁首右側會與地圖右側面板重疊）。
// 只放已上線的紀錄類型；生活紀錄、貓咪相遇在 Phase 5 加入。
import Link from "next/link";
import { MapPinCheck, Plus, TrainTrack } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/record/visit", label: "登記造訪", icon: MapPinCheck },
  { href: "/record/ride", label: "新增乘車", icon: TrainTrack },
] as const;

function Items() {
  return ITEMS.map(({ href, label, icon: Icon }) => (
    <DropdownMenuItem key={href} asChild className="min-h-11">
      <Link href={href}>
        <Icon aria-hidden="true" />
        {label}
      </Link>
    </DropdownMenuItem>
  ));
}

/** 手機：浮動按鈕。z-index 低於地圖的車站面板（z-20），打開面板時不會蓋住內容。 */
export function RecordFab() {
  return (
    <div className="fixed right-4 bottom-[calc(var(--bottom-nav-height)+max(12px,env(safe-area-inset-bottom))+16px)] z-[15] md:hidden">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button className="h-12 rounded-full px-5 shadow-lg">
            <Plus aria-hidden="true" />
            紀錄
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" side="top" className="w-44">
          <Items />
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

/** 平板與桌面：側邊導覽頂端的按鈕；收合時只顯示圖示。 */
export function RecordSidebarButton({ expanded }: { expanded: boolean }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button className={cn("h-11 justify-start gap-3 px-2.5")} aria-label="新增紀錄">
          <Plus aria-hidden="true" className="size-6" />
          <span className={cn("sr-only", expanded && "lg:not-sr-only")}>紀錄</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="right" className="w-44">
        <Items />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
