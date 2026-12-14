/** 五大入口與設定頁（UI_SPEC §0.1） */
export const MAIN_PAGES = [
  { path: "/map", title: "探索地圖", mode: "explore" },
  { path: "/lines", title: "鐵道路線", mode: "explore" },
  { path: "/trips", title: "旅行日誌", mode: "memory" },
  { path: "/life", title: "生活圖鑑", mode: "memory" },
  { path: "/footprints", title: "我們的足跡", mode: "memory" },
] as const;

export const ALL_PAGES = [
  ...MAIN_PAGES,
  { path: "/settings", title: "設定", mode: "explore" },
] as const;

export const MOBILE = { width: 390, height: 844 };
export const TABLET = { width: 820, height: 1180 };
export const DESKTOP = { width: 1280, height: 800 };
