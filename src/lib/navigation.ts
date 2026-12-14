import {
  BookOpenIcon,
  FootprintsIcon,
  MapIcon,
  SparklesIcon,
  TrainTrackIcon,
  type LucideIcon,
} from "lucide-react";

/** 介面模式（DESIGN_SYSTEM §1）：探索＝現代地圖工具，回憶＝日系旅行手帳 */
export type UiMode = "explore" | "memory";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  mode: UiMode;
}

/**
 * 五大主要導覽（UI_SPEC §0.1）。數量固定為 5，新增模組（如鐵道貓咪）
 * 放在既有入口內，不得增加此清單（D-27）。
 */
export const PRIMARY_NAV: readonly NavItem[] = [
  { href: "/map", label: "探索地圖", icon: MapIcon, mode: "explore" },
  { href: "/lines", label: "鐵道路線", icon: TrainTrackIcon, mode: "explore" },
  { href: "/trips", label: "旅行日誌", icon: BookOpenIcon, mode: "memory" },
  { href: "/life", label: "生活圖鑑", icon: SparklesIcon, mode: "memory" },
  { href: "/footprints", label: "我們的足跡", icon: FootprintsIcon, mode: "memory" },
] as const;

/**
 * 判斷導覽項目是否為目前頁面：完全相同或為其子路徑。
 * 例如 /life/cats 屬於「生活圖鑑」，但 /lifestyle 不屬於。
 */
export function isNavActive(pathname: string | null, href: string): boolean {
  if (!pathname) return false;
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return path === href || path.startsWith(`${href}/`);
}
