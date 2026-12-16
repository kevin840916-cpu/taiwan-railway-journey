// 站址欄位的顯示文字（值對應 rail.station_sites 的 check constraint）。
// 未列出的值一律顯示「未確認」，不猜測。

export const SITE_ROLE_LABELS: Record<string, string> = {
  current: "現行站址",
  former: "歷史站址",
  planned: "規劃站址",
};

export const LOCATION_PRECISION_LABELS: Record<string, string> = {
  exact: "精確",
  approximate: "概略",
  unknown: "位置不明",
};

export const PRESERVATION_LABELS: Record<string, string> = {
  in_service: "使用中",
  preserved: "保存",
  heritage: "文化資產",
  ruins: "遺構",
  demolished: "已拆除",
  unknown: "未確認",
};

export const ACCESS_LABELS: Record<string, string> = {
  open: "可自由造訪",
  limited: "限時或限區造訪",
  closed: "不可造訪",
  unknown: "未確認",
};

export function labelOf(map: Record<string, string>, value: string): string {
  return map[value] ?? "未確認";
}

/** 里程（公里）顯示文字；null 表示沒有里程。估算值（依 OSM 線型，D-60）前面加「約」、只取一位小數 */
export function formatKm(
  km: number | null | undefined,
  { estimated = false }: { estimated?: boolean } = {},
): string | null {
  if (km == null) return null;
  if (estimated) return `約 ${km.toLocaleString("zh-TW", { maximumFractionDigits: 1 })} km`;
  return `${km.toLocaleString("zh-TW", { maximumFractionDigits: 2 })} km`;
}

/** 登記造訪時的站址選項文字：有名稱用名稱，否則用角色；同角色多個時加上序號。 */
export function siteChoices(
  sites: readonly { key: string; role: string; label: string | null }[],
): { key: string; label: string }[] {
  return sites.map((s) => ({
    key: s.key,
    label:
      s.label ??
      `${labelOf(SITE_ROLE_LABELS, s.role)}${sites.filter((x) => x.role === s.role).length > 1 ? `（${s.key}）` : ""}`,
  }));
}
