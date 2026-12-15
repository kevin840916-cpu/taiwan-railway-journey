"use client";
// 選擇車站：輸入站名（含英文名、舊站名）後從結果中點選。用於登記造訪與乘車的上下車站、經由站。
import { useId, useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { searchStations } from "@/domain/rail/search";
import { cn } from "@/lib/utils";

export type PickableStation = {
  code: string;
  nameZh: string;
  nameEn: string | null;
  systemName: string;
  aliases?: { name: string; type: string }[];
};

export function StationPicker({
  stations,
  label,
  onPick,
  showSystem = true,
  className,
}: {
  stations: PickableStation[];
  label: string;
  onPick: (code: string) => void;
  showSystem?: boolean;
  className?: string;
}) {
  const id = useId();
  const [query, setQuery] = useState("");
  const hits = useMemo(() => searchStations(stations, query, 10), [stations, query]);
  return (
    <div className={cn("space-y-2", className)}>
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="search"
        placeholder="輸入站名"
        className="h-11"
        autoComplete="off"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-describedby={`${id}-hint`}
      />
      <p id={`${id}-hint`} className="sr-only">
        輸入後，結果會列在下方，可用 Tab 鍵移動並按 Enter 選擇。
      </p>
      {query.trim() && (
        <ul aria-label={`${label}搜尋結果`} className="flex flex-col rounded-md border">
          {hits.length === 0 && (
            <li className="px-3 py-2 text-sm text-muted-foreground">找不到符合的車站</li>
          )}
          {hits.map((h) => (
            <li key={h.station.code}>
              <button
                type="button"
                className="flex min-h-11 w-full items-center gap-2 px-3 text-left text-sm hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none"
                onClick={() => {
                  onPick(h.station.code);
                  setQuery("");
                }}
              >
                <span className="flex-1">
                  {h.station.nameZh}
                  {h.matchedAlias && (
                    <span className="ml-2 text-xs text-muted-foreground">
                      舊名：{h.matchedAlias.name}
                    </span>
                  )}
                </span>
                {showSystem && (
                  <span className="text-xs text-muted-foreground">{h.station.systemName}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
