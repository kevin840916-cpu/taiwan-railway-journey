import { cn } from "@/lib/utils";

/** 車站狀態（BUSINESS_RULES BR-01～BR-04） */
export type StationStatus = "unvisited" | "passed" | "unlocked" | "explored";

export const STATION_STATUS_LABEL: Record<StationStatus, string> = {
  unvisited: "未造訪",
  passed: "曾經過",
  unlocked: "已解鎖",
  explored: "深度探索",
};

/**
 * 狀態圖示（原創 SVG，DESIGN_SYSTEM §2.2）：以形狀區分，不只靠顏色。
 * 未造訪＝空心圓、曾經過＝虛線圓、已解鎖＝實心印章、深度探索＝星形印章。
 * 外框一律使用墨綠黑，確保在淺色背景上可辨識（狀態色本身對比不足 3:1）。
 */
export function StationStatusIcon({
  status,
  className,
}: {
  status: StationStatus;
  className?: string;
}) {
  const common = {
    viewBox: "0 0 20 20",
    "aria-hidden": true,
    className: cn("size-5 shrink-0", className),
  } as const;

  switch (status) {
    case "unvisited":
      return (
        <svg {...common}>
          <circle
            cx="10"
            cy="10"
            r="7"
            fill="var(--brand-surface)"
            stroke="var(--brand-ink)"
            strokeWidth="1.75"
          />
        </svg>
      );
    case "passed":
      return (
        <svg {...common}>
          <circle
            cx="10"
            cy="10"
            r="7"
            fill="var(--status-passed)"
            stroke="var(--brand-ink)"
            strokeWidth="1.75"
            strokeDasharray="3 2.5"
          />
        </svg>
      );
    case "unlocked":
      return (
        <svg {...common}>
          <circle cx="10" cy="10" r="8" fill="var(--status-unlocked-strong)" />
          <circle
            cx="10"
            cy="10"
            r="5.5"
            fill="none"
            stroke="var(--brand-surface)"
            strokeWidth="1.25"
          />
          <circle cx="10" cy="10" r="2.25" fill="var(--brand-surface)" />
        </svg>
      );
    case "explored":
      return (
        <svg {...common}>
          <circle cx="10" cy="10" r="8.5" fill="var(--brand-brick-strong)" />
          <path
            d="M10 4.6l1.55 3.3 3.6.45-2.65 2.5.68 3.57L10 12.67l-3.18 1.75.68-3.57-2.65-2.5 3.6-.45z"
            fill="var(--brand-surface)"
          />
        </svg>
      );
  }
}

/**
 * 車站狀態標籤：圖示＋文字（不可只用顏色，CLAUDE.md §6）。
 */
export function StationStatusBadge({
  status,
  className,
}: {
  status: StationStatus;
  className?: string;
}) {
  return (
    <span
      data-status={status}
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-sm font-medium text-ink",
        status === "unvisited" && "border-status-unvisited bg-surface",
        status === "passed" && "border-status-passed bg-status-passed/15",
        status === "unlocked" && "border-status-unlocked bg-status-unlocked/12",
        status === "explored" && "border-status-explored bg-status-explored/12",
        className,
      )}
    >
      <StationStatusIcon status={status} className="size-4" />
      {STATION_STATUS_LABEL[status]}
    </span>
  );
}
