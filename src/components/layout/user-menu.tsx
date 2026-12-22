"use client";

import { Suspense } from "react";
import Link from "next/link";
import { LogOutIcon, SettingsIcon, UserRoundIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { signOut } from "@/data/auth/actions";
import { useViewer } from "@/features/auth/viewer-context";
import { cn } from "@/lib/utils";

interface UserMenuProps {
  /** sidebar：側邊導覽底部；header：手機頁首右上角 */
  variant: "sidebar" | "header";
  expanded?: boolean;
}

/**
 * 使用者選單（UI_SPEC §0.1）：顯示目前成員名稱、設定與登出。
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
          <Suspense fallback="載入中…">
            <ViewerName />
          </Suspense>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild className="min-h-11">
          <Link href="/settings">
            <SettingsIcon aria-hidden="true" />
            設定
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild className="min-h-11">
          <form action={signOut} className="w-full">
            <button type="submit" className="flex w-full items-center gap-2">
              <LogOutIcon aria-hidden="true" />
              登出
            </button>
          </form>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ViewerName() {
  const viewer = useViewer();
  if (!viewer) return <>未登入</>;
  return (
    <>
      <span className="block font-medium text-foreground">{viewer.displayName}</span>
      <span className="block text-xs">{viewer.workspaceName}</span>
    </>
  );
}
