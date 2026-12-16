"use client";
// 路線頁「只看未造訪車站」（UI_SPEC §4）：只切換顯示，不重新查詢。曾經過也算還沒造訪。
import { useState, type ReactNode } from "react";

export function UnvisitedFilter({
  remaining,
  children,
}: {
  /** 還沒解鎖的車站數，顯示在切換旁 */
  remaining: number;
  children: ReactNode;
}) {
  const [only, setOnly] = useState(false);
  return (
    <div className="group flex flex-col gap-3" data-only={only ? "unvisited" : "all"}>
      <label className="flex min-h-11 items-center gap-3 self-start text-sm">
        <input
          type="checkbox"
          className="size-5 accent-primary"
          checked={only}
          onChange={(e) => setOnly(e.target.checked)}
        />
        只看還沒造訪的車站（{remaining} 站，含曾經過）
      </label>
      {only && remaining === 0 && (
        <p role="status" className="text-sm text-muted-foreground">
          這條路線的車站都解鎖了！
        </p>
      )}
      {children}
    </div>
  );
}
