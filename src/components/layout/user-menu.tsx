"use client";

import Link from "next/link";
import { SettingsIcon, UserRoundIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

interface UserMenuProps {
  /** sidebar：側邊導覽底部；header：手機頁首右上角 */
  variant: "sidebar" | "header";
  expanded?: boolean;
}

/**
 * 使用者選單（UI_SPEC §0.1）。
 * Phase 1 尚未有登入（Phase 4），因此不顯示任何帳號名稱或頭像，
 * 也不提供假的登出按鈕，只提供「設定」入口並如實說明。
 */
export function UserMenu({ variant, expanded = false }: UserMenuProps) {
  const isSidebar = variant === "sidebar";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size={isSidebar ? "default" : "icon"}
          aria-label="使用者選單"
          className={cn(isSidebar && "justify-start gap-3 px-2.5 text-muted-foreground")}
        >
          <UserRoundIcon aria-hidden="true" className="size-6" />
          {isSidebar && (
            <span className={cn("sr-only", expanded && "lg:not-sr-only")}>使用者選單</span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align={isSidebar ? "start" : "end"}
        side={isSidebar ? "right" : "bottom"}
        className="w-60"
      >
        <DropdownMenuLabel className="font-normal text-muted-foreground">
          尚未登入（帳號功能於 Phase 4 提供）
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild className="min-h-11">
          <Link href="/settings">
            <SettingsIcon aria-hidden="true" />
            設定
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
