"use client";

// 探索地圖（UI_SPEC §1）：搜尋（含舊站名）、附近車站、圖層、列表檢視、車站面板。
// Phase 4：地圖畫好後才取得目前視角的車站狀態（不影響第一次繪製，NFR-01），面板可快速登記造訪。
// 貓咪圖層只有開關與空白狀態（Phase 5 串接）。
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Cat,
  Layers,
  List,
  LocateFixed,
  Map as MapIcon,
  PawPrint,
  Search,
  TrainFront,
  TriangleAlert,
  X,
} from "lucide-react";
import { UserMenu } from "@/components/layout/user-menu";
import {
  STATION_STATUS_LABEL,
  StationStatusBadge,
  StationStatusIcon,
  type StationStatus,
} from "@/components/station/station-status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { saveDefaultView } from "@/data/journal/record-actions";
import { formatFuzzyDate } from "@/domain/journal/dates";
import { parseView, type ViewKey } from "@/domain/journal/view";
import { ALIAS_TYPE_LABELS, searchStations } from "@/domain/rail/search";
import { useViewer } from "@/features/auth/viewer-context";
import { QuickVisitForm } from "@/features/records/quick-visit-form";
import type { MemberOption } from "@/features/records/record-fields";
import { ViewSwitcher } from "@/features/records/view-switcher";
import { formatDistance, nearby, type NearbyResult } from "@/domain/rail/nearby";
import { cn } from "@/lib/utils";
import type { FocusTarget, GeometryStatus, StatusMap } from "./map-canvas";
import type { MapData, MapGroup, MapStation } from "./map-data";

const MapCanvas = dynamic(() => import("./map-canvas"), {
  ssr: false,
  loading: () => (
    <div className="absolute inset-0 flex items-center justify-center bg-muted text-sm text-muted-foreground">
      地圖載入中…
    </div>
  ),
});

type Selection = { kind: "station" | "group"; code: string };
type Panel =
  | { type: "none" }
  | { type: "selection" }
  | {
      type: "nearby";
      state: "locating" | "denied" | "unavailable" | "done";
      results: NearbyResult<MapStation>[];
    }
  | { type: "layers" };

const NEARBY_RADIUS_M = 3000;

/** 車站狀態摘要（/api/me/station-status 的一列） */
export type StatusEntry = {
  status: StationStatus;
  visitCount: number;
  firstOn: string | null;
  firstPrecision: string | null;
  lastOn: string | null;
  lastPrecision: string | null;
};
type StatusState =
  | { state: "loading" }
  | { state: "error" }
  | { state: "loaded"; view: ViewKey; byCode: Map<string, StatusEntry>; fallback: boolean };

type StatusTuple = [
  string,
  StationStatus,
  number,
  string | null,
  string | null,
  string | null,
  string | null,
];

/** view 為 null 時由伺服器使用者偏好決定（BR-53），回應會帶回實際使用的視角 */
async function fetchStatuses(view: ViewKey | null, signal: AbortSignal): Promise<StatusState> {
  try {
    const qs = view ? `?view=${view}` : "";
    const res = await fetch(`/api/me/station-status${qs}`, { signal, cache: "no-store" });
    if (!res.ok) return { state: "error" };
    const json = (await res.json()) as {
      view: ViewKey;
      fallback: boolean;
      stations: StatusTuple[];
    };
    return {
      state: "loaded",
      view: json.view,
      fallback: json.fallback,
      byCode: new Map(
        json.stations.map(([code, status, visitCount, firstOn, firstP, lastOn, lastP]) => [
          code,
          {
            status,
            visitCount,
            firstOn,
            firstPrecision: firstP,
            lastOn,
            lastPrecision: lastP,
          },
        ]),
      ),
    };
  } catch (error) {
    if ((error as Error).name === "AbortError") throw error;
    return { state: "error" };
  }
}

export function MapExplorer({ data }: { data: MapData }) {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  // 使用者明確選擇（或網址指定）的視角；null 表示沿用偏好設定。
  // 不在這裡讀取登入者資料，地圖第一次繪製不必等待（NFR-01）。
  const [view, setView] = useState<ViewKey | null>(() => parseView(searchParams.get("view")));
  const [statusState, setStatusState] = useState<StatusState>({ state: "loading" });
  const [statusKey, setStatusKey] = useState(0);
  const refreshStatuses = useCallback(() => setStatusKey((k) => k + 1), []);
  const stationByCode = useMemo(() => new Map(data.stations.map((s) => [s.code, s])), [data]);
  const groupByCode = useMemo(() => new Map(data.groups.map((g) => [g.code, g])), [data]);

  const initialSystem = searchParams.get("system");
  const [hiddenSystems, setHiddenSystems] = useState<ReadonlySet<string>>(() =>
    initialSystem && data.systems.some((s) => s.code === initialSystem)
      ? new Set(data.systems.map((s) => s.code).filter((c) => c !== initialSystem))
      : new Set(),
  );
  const [catLayer, setCatLayer] = useState(() => searchParams.get("layer") === "cats");
  const [historyLayer, setHistoryLayer] = useState(() => searchParams.get("layer") === "history");
  const [selected, setSelected] = useState<Selection | null>(() => {
    const code = searchParams.get("station");
    const st = code ? stationByCode.get(code) : undefined;
    if (!st) return null;
    return st.group ? { kind: "group", code: st.group } : { kind: "station", code: st.code };
  });
  const [panel, setPanel] = useState<Panel>(() =>
    selected ? { type: "selection" } : { type: "none" },
  );
  const [listView, setListView] = useState(false);
  const [basemapError, setBasemapError] = useState(false);
  const [geometry, setGeometry] = useState<GeometryStatus | null>(null);
  const [ready, setReady] = useState(false);

  // 地圖第一次畫好後才取得狀態；切換視角或登記、復原後重新取得
  useEffect(() => {
    if (!ready) return;
    const ctrl = new AbortController();
    fetchStatuses(view, ctrl.signal).then(setStatusState, () => {});
    return () => ctrl.abort();
  }, [ready, view, statusKey]);

  const statuses: StatusMap | null = useMemo(
    () =>
      statusState.state === "loaded"
        ? new Map([...statusState.byCode].map(([code, e]) => [code, e.status]))
        : null,
    [statusState],
  );

  const changeView = (v: ViewKey) => {
    setView(v);
    setStatusState({ state: "loading" });
    void saveDefaultView(v).catch(() => {});
  };
  const [focus, setFocus] = useState<FocusTarget | null>(() => {
    const code = searchParams.get("station");
    const st = code ? stationByCode.get(code) : undefined;
    return st ? { lon: st.lon, lat: st.lat, zoom: 13, key: 0 } : null;
  });

  // 網址參數同步（?station=、?system=、?layer=），以 replaceState 更新，不產生瀏覽紀錄
  useEffect(() => {
    const params = new URLSearchParams();
    if (selected) {
      const code =
        selected.kind === "station" ? selected.code : groupByCode.get(selected.code)?.stations[0];
      if (code) params.set("station", code);
    }
    const visible = data.systems.filter((s) => !hiddenSystems.has(s.code));
    if (visible.length === 1 && hiddenSystems.size > 0) params.set("system", visible[0].code);
    if (catLayer) params.set("layer", "cats");
    else if (historyLayer) params.set("layer", "history");
    if (view) params.set("view", view);
    const qs = params.toString();
    window.history.replaceState(null, "", qs ? `${pathname}?${qs}` : pathname);
  }, [selected, hiddenSystems, catLayer, historyLayer, pathname, data.systems, groupByCode, view]);

  const select = useCallback(
    (sel: Selection, fly = false) => {
      setSelected(sel);
      setPanel({ type: "selection" });
      if (fly) {
        const p = sel.kind === "station" ? stationByCode.get(sel.code) : groupByCode.get(sel.code);
        if (p) setFocus((f) => ({ lon: p.lon, lat: p.lat, zoom: 14, key: (f?.key ?? 0) + 1 }));
      }
    },
    [stationByCode, groupByCode],
  );

  const selectStationCode = useCallback(
    (code: string, fly = true) => {
      const st = stationByCode.get(code);
      if (!st) return;
      select(st.group ? { kind: "group", code: st.group } : { kind: "station", code }, fly);
    },
    [select, stationByCode],
  );

  const locate = () => {
    if (!("geolocation" in navigator)) {
      setPanel({ type: "nearby", state: "unavailable", results: [] });
      return;
    }
    setPanel({ type: "nearby", state: "locating", results: [] });
    // 只在使用者按下按鈕時取得一次位置；座標只在瀏覽器內計算，不送出、不保存（D-56）
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const origin = { lon: pos.coords.longitude, lat: pos.coords.latitude };
        const results = nearby(origin, data.stations, (s) => s, {
          radiusM: NEARBY_RADIUS_M,
          limit: 20,
        });
        setPanel({ type: "nearby", state: "done", results });
        setFocus((f) => ({ ...origin, zoom: 13, key: (f?.key ?? 0) + 1 }));
      },
      (err) =>
        setPanel({
          type: "nearby",
          state: err.code === err.PERMISSION_DENIED ? "denied" : "unavailable",
          results: [],
        }),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    );
  };

  const toggleSystem = (code: string, on: boolean) =>
    setHiddenSystems((prev) => {
      const next = new Set(prev);
      if (on) next.delete(code);
      else next.add(code);
      return next;
    });

  const visibleStations = data.stations.filter((s) => !hiddenSystems.has(s.system));

  return (
    <div
      className="relative h-[calc(100dvh-var(--bottom-nav-height)-max(12px,env(safe-area-inset-bottom)))] overflow-hidden md:h-dvh"
      data-map-ready={ready}
      data-basemap-error={basemapError}
      data-geometry={geometry?.state ?? "pending"}
      data-hidden-systems={[...hiddenSystems].sort().join(",")}
      data-status={statusState.state}
    >
      <h1 className="sr-only">探索地圖</h1>

      <section
        role="application"
        aria-label="鐵道地圖。地圖畫布無法以鍵盤完整操作，請使用「列表」檢視或搜尋選擇車站。"
        aria-hidden={listView}
        className={cn("absolute inset-0", listView && "invisible")}
      >
        <MapCanvas
          data={data}
          statuses={statuses}
          hiddenSystems={hiddenSystems}
          selected={selected}
          focus={focus}
          onSelect={(sel) => select(sel)}
          onBasemapError={() => setBasemapError(true)}
          onReady={() => setReady(true)}
          onGeometry={setGeometry}
        />
      </section>

      {listView && (
        <StationList
          data={data}
          hiddenSystems={hiddenSystems}
          onPick={(code) => {
            setListView(false);
            selectStationCode(code);
          }}
        />
      )}

      {/* 頂部：搜尋與工具列 */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-col gap-2 p-3 pt-[max(12px,env(safe-area-inset-top))] md:right-[396px] md:p-4">
        <div className="pointer-events-auto flex gap-2">
          <StationSearch stations={visibleStations} onPick={(code) => selectStationCode(code)} />
          <Button
            variant="outline"
            size="icon"
            className="bg-card shadow-sm"
            aria-label="附近車站"
            onClick={locate}
          >
            <LocateFixed aria-hidden="true" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="bg-card shadow-sm"
            aria-label="圖層"
            aria-expanded={panel.type === "layers"}
            onClick={() =>
              setPanel(panel.type === "layers" ? { type: "none" } : { type: "layers" })
            }
          >
            <Layers aria-hidden="true" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="bg-card shadow-sm"
            aria-label={listView ? "地圖檢視" : "列表檢視"}
            aria-pressed={listView}
            onClick={() => setListView((v) => !v)}
          >
            {listView ? <MapIcon aria-hidden="true" /> : <List aria-hidden="true" />}
          </Button>
          {/* 地圖頁沒有頁首，手機的使用者選單放在工具列（桌面在側邊導覽） */}
          <div className="rounded-md bg-card shadow-sm md:hidden">
            <UserMenu variant="header" />
          </div>
        </div>
        {
          <div className="pointer-events-auto flex flex-wrap items-center gap-2 self-start">
            <Suspense fallback={null}>
              <MapViewSwitcher
                value={view ?? (statusState.state === "loaded" ? statusState.view : null)}
                onChange={changeView}
              />
            </Suspense>
            {statusState.state === "error" && (
              <p
                role="status"
                className="flex items-center gap-2 rounded-md border bg-card px-3 py-2 text-sm shadow-sm"
              >
                <TriangleAlert className="size-4 shrink-0 text-destructive" aria-hidden="true" />
                造訪狀態暫時無法載入
                <Button variant="outline" size="sm" className="h-9" onClick={refreshStatuses}>
                  重試
                </Button>
              </p>
            )}
            {statusState.state === "loaded" && statusState.fallback && (
              <p className="rounded-md bg-card/90 px-2 py-1 text-xs text-muted-foreground shadow-sm">
                另一半加入前，只顯示你的足跡
              </p>
            )}
          </div>
        }
        {/* 線型檔載入前或失敗時整張圖都是直線；載入後只剩沒有線型的路段以虛線示意 */}
        {!listView && geometry?.state !== "loaded" && (
          <p className="pointer-events-auto self-start rounded-md bg-card/90 px-2 py-1 text-xs text-muted-foreground shadow-sm">
            路線為示意：站與站之間以直線連接
          </p>
        )}
        {!listView && geometry?.state === "loaded" && geometry.approximate > 0 && (
          <p className="pointer-events-auto self-start rounded-md bg-card/90 px-2 py-1 text-xs text-muted-foreground shadow-sm">
            虛線路段為示意：站與站之間以直線連接
          </p>
        )}
        {basemapError && (
          <p
            role="status"
            className="pointer-events-auto flex items-center gap-2 self-start rounded-md border bg-card px-3 py-2 text-sm shadow-sm"
          >
            <TriangleAlert className="size-4 shrink-0 text-destructive" aria-hidden="true" />
            底圖暫時無法載入，鐵道路線與車站照常顯示。
          </p>
        )}
        {catLayer && (
          <p
            role="status"
            className="pointer-events-auto flex items-center gap-2 self-start rounded-md border bg-card px-3 py-2 text-sm shadow-sm"
          >
            <PawPrint className="size-4 shrink-0" aria-hidden="true" />
            目前沒有貓咪相遇紀錄。Phase 5 開放記錄後，遇見貓咪的車站會顯示貓掌。
          </p>
        )}
        {historyLayer && (
          <p
            role="status"
            className="pointer-events-auto self-start rounded-md border bg-card px-3 py-2 text-sm shadow-sm"
          >
            歷史車站尚未收錄（需人工考證後匯入）。
          </p>
        )}
      </div>

      {panel.type !== "none" && (
        <SidePanel
          title={
            panel.type === "layers" ? "圖層" : panel.type === "nearby" ? "附近車站" : "車站資訊"
          }
          onClose={() => {
            setPanel({ type: "none" });
            if (panel.type === "selection") setSelected(null);
          }}
        >
          {panel.type === "layers" && (
            <LayersPanel
              data={data}
              hiddenSystems={hiddenSystems}
              onToggleSystem={toggleSystem}
              catLayer={catLayer}
              onCatLayer={setCatLayer}
              historyLayer={historyLayer}
              onHistoryLayer={setHistoryLayer}
            />
          )}
          {panel.type === "nearby" && (
            <NearbyPanel
              state={panel.state}
              results={panel.results}
              onPick={(code) => selectStationCode(code)}
            />
          )}
          {panel.type === "selection" && selected && (
            <SelectionPanel
              selection={selected}
              stationByCode={stationByCode}
              groupByCode={groupByCode}
              catLayer={catLayer}
              statusState={statusState}
              onRecorded={refreshStatuses}
            />
          )}
        </SidePanel>
      )}
    </div>
  );
}

function SidePanel({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <aside
      aria-labelledby={id}
      className="absolute inset-x-0 bottom-0 z-20 flex max-h-[60%] flex-col rounded-t-xl border-t bg-card shadow-lg md:inset-y-0 md:right-0 md:left-auto md:max-h-none md:w-[380px] md:rounded-none md:border-t-0 md:border-l"
    >
      <div className="flex items-center gap-2 border-b px-4 py-1">
        <h2 id={id} className="flex-1 text-base font-bold">
          {title}
        </h2>
        <Button variant="ghost" size="icon" aria-label={`關閉${title}`} onClick={onClose}>
          <X aria-hidden="true" />
        </Button>
      </div>
      <div className="overflow-y-auto px-4 py-3">{children}</div>
    </aside>
  );
}

function StationSearch({
  stations,
  onPick,
}: {
  stations: MapStation[];
  onPick: (code: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const hits = useMemo(() => searchStations(stations, query, 12), [stations, query]);
  const inputRef = useRef<HTMLInputElement>(null);

  const pick = (code: string) => {
    onPick(code);
    setOpen(false);
    setQuery("");
    inputRef.current?.blur();
  };

  return (
    <div className="relative min-w-0 flex-1">
      <Search
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <Input
        ref={inputRef}
        type="search"
        role="combobox"
        aria-label="搜尋車站（站名、英文名、舊站名）"
        aria-expanded={open && hits.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && hits[active] ? `${listId}-${active}` : undefined}
        placeholder="搜尋車站"
        className="h-11 bg-card pl-9 shadow-sm"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, hits.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter" && hits[active]) {
            e.preventDefault();
            pick(hits[active].station.code);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      {open && query.trim() && (
        <ul
          id={listId}
          role="listbox"
          aria-label="搜尋結果"
          className="absolute inset-x-0 top-full mt-1 max-h-80 overflow-y-auto rounded-md border bg-card py-1 shadow-lg"
        >
          {hits.length === 0 && (
            <li className="px-3 py-2 text-sm text-muted-foreground">找不到符合的車站</li>
          )}
          {hits.map((h, i) => (
            <li
              key={h.station.code}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className={cn(
                "flex min-h-11 cursor-pointer flex-col justify-center px-3 py-1.5",
                i === active && "bg-muted",
              )}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(h.station.code);
              }}
              onMouseEnter={() => setActive(i)}
            >
              <span className="text-sm font-medium">
                {h.station.nameZh}
                <span className="ml-2 text-xs text-muted-foreground">{h.station.systemName}</span>
              </span>
              {h.matchedAlias && (
                <span className="text-xs text-muted-foreground">
                  {ALIAS_TYPE_LABELS[h.matchedAlias.type] ?? "別名"}：{h.matchedAlias.name}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function LayersPanel(props: {
  data: MapData;
  hiddenSystems: ReadonlySet<string>;
  onToggleSystem: (code: string, on: boolean) => void;
  catLayer: boolean;
  onCatLayer: (on: boolean) => void;
  historyLayer: boolean;
  onHistoryLayer: (on: boolean) => void;
}) {
  const systems = props.data.systems.filter((s) => s.stationCount > 0);
  return (
    <div className="flex flex-col gap-4 text-sm">
      <div>
        <p className="mb-1 font-medium">車站狀態（依目前視角）</p>
        <ul className="grid grid-cols-2 gap-1">
          {(["unvisited", "passed", "unlocked"] as const).map((st) => (
            <li key={st} className="flex items-center gap-2">
              <StationStatusIcon status={st} className="size-4" />
              {STATION_STATUS_LABEL[st]}
            </li>
          ))}
        </ul>
        <p className="mt-1 text-xs text-muted-foreground">
          轉乘群組以膠囊顯示，各站狀態請點開查看。深度探索於 Phase 5 開放。
        </p>
      </div>
      <fieldset>
        <legend className="mb-1 font-medium">鐵道系統</legend>
        <ul>
          {systems.map((s) => (
            <li key={s.code}>
              <ToggleRow
                label={s.nameZh}
                hint={`${s.stationCount} 站`}
                checked={!props.hiddenSystems.has(s.code)}
                onChange={(on) => props.onToggleSystem(s.code, on)}
              />
            </li>
          ))}
        </ul>
      </fieldset>
      <fieldset>
        <legend className="mb-1 font-medium">其他圖層</legend>
        <ToggleRow
          label="歷史車站"
          hint="尚未收錄"
          checked={props.historyLayer}
          onChange={props.onHistoryLayer}
        />
        <ToggleRow
          label="貓咪"
          hint="Phase 5 開放記錄"
          checked={props.catLayer}
          onChange={props.onCatLayer}
          icon={Cat}
        />
        <ToggleRow
          label="願望清單"
          hint="Phase 6 開放"
          checked={false}
          onChange={() => {}}
          disabled
        />
      </fieldset>
    </div>
  );
}

function ToggleRow({
  label,
  hint,
  checked,
  onChange,
  disabled,
  icon: Icon,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
  icon?: typeof Cat;
}) {
  const id = useId();
  return (
    <div className="flex min-h-11 items-center gap-3">
      <label
        htmlFor={id}
        className={cn("flex flex-1 items-center gap-2", disabled && "text-muted-foreground")}
      >
        {Icon && <Icon className="size-4" aria-hidden="true" />}
        {label}
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      </label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} disabled={disabled} />
    </div>
  );
}

function NearbyPanel({
  state,
  results,
  onPick,
}: {
  state: "locating" | "denied" | "unavailable" | "done";
  results: NearbyResult<MapStation>[];
  onPick: (code: string) => void;
}) {
  if (state === "locating")
    return <p className="text-sm text-muted-foreground">正在取得目前位置…</p>;
  if (state === "denied" || state === "unavailable") {
    return (
      <p role="alert" className="text-sm">
        {state === "denied" ? "沒有定位權限，無法查詢附近車站。" : "目前無法取得位置。"}
        你可以改用上方的搜尋找車站。位置只用來計算距離，不會送出或保存。
      </p>
    );
  }
  if (results.length === 0) {
    return (
      <p className="text-sm">附近 {formatDistance(NEARBY_RADIUS_M)} 內沒有車站，可改用搜尋。</p>
    );
  }
  return (
    <ul className="flex flex-col">
      {results.map(({ item, distanceM }) => (
        <li key={item.code}>
          <button
            type="button"
            className="flex min-h-11 w-full items-center gap-3 rounded-md px-2 text-left hover:bg-muted"
            onClick={() => onPick(item.code)}
          >
            <TrainFront className="size-4 shrink-0" aria-hidden="true" />
            <span className="flex-1">
              {item.nameZh}
              <span className="ml-2 text-xs text-muted-foreground">{item.systemName}</span>
            </span>
            <span className="text-xs text-muted-foreground">{formatDistance(distanceM)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function StationSummary({ station }: { station: MapStation }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-lg font-bold">
        {station.nameZh}
        {station.nameEn && (
          <span className="ml-2 text-sm font-normal text-muted-foreground">{station.nameEn}</span>
        )}
      </p>
      <p className="text-sm">
        {station.systemName}
        {station.lines.length > 0 && (
          <span className="text-muted-foreground">｜{station.lines.join("、")}</span>
        )}
      </p>
      {station.aliases.length > 0 && (
        <p className="text-xs text-muted-foreground">
          {station.aliases
            .map((a) => `${ALIAS_TYPE_LABELS[a.type] ?? "別名"}：${a.name}`)
            .join("、")}
        </p>
      )}
    </div>
  );
}

function SelectionPanel({
  selection,
  stationByCode,
  groupByCode,
  catLayer,
  statusState,
  onRecorded,
}: {
  selection: Selection;
  stationByCode: Map<string, MapStation>;
  groupByCode: Map<string, MapGroup>;
  catLayer: boolean;
  statusState: StatusState;
  onRecorded: () => void;
}) {
  const group = selection.kind === "group" ? groupByCode.get(selection.code) : undefined;
  const station = selection.kind === "station" ? stationByCode.get(selection.code) : undefined;
  const footer = catLayer && (
    <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
      <PawPrint className="size-4" aria-hidden="true" />
      這裡還沒有貓咪相遇紀錄。
    </p>
  );
  const record = (s: MapStation) => (
    <Suspense key={s.code} fallback={null}>
      <StationRecord station={s} statusState={statusState} onRecorded={onRecorded} />
    </Suspense>
  );

  if (group) {
    return (
      <div>
        <p className="text-lg font-bold">{group.nameZh}</p>
        <p className="text-sm text-muted-foreground">
          轉乘群組：{group.stations.length} 座車站，各自登記與解鎖
        </p>
        <ul className="mt-3 flex flex-col gap-3">
          {group.stations.map((code) => {
            const s = stationByCode.get(code);
            if (!s) return null;
            return (
              <li key={code} className="rounded-md border p-3">
                <StationSummary station={s} />
                {record(s)}
                <Button asChild variant="outline" size="sm" className="mt-2 h-11">
                  <Link href={`/stations/${s.code}`}>
                    查看{s.nameZh}（{s.systemName}）車站頁
                  </Link>
                </Button>
              </li>
            );
          })}
        </ul>
        {footer}
      </div>
    );
  }
  if (!station) return null;
  return (
    <div>
      <StationSummary station={station} />
      {record(station)}
      <Button asChild variant="outline" className="mt-2 h-11">
        <Link href={`/stations/${station.code}`}>查看車站頁</Link>
      </Button>
      {footer}
    </div>
  );
}

/** 視角切換：需要成員名單（顯示另一半的名字），放在自己的 Suspense 內，不阻擋地圖繪製 */
function MapViewSwitcher({
  value,
  onChange,
}: {
  value: ViewKey | null;
  onChange: (v: ViewKey) => void;
}) {
  const viewer = useViewer();
  if (!viewer) return null;
  return (
    <ViewSwitcher
      value={value ?? viewer.defaultView}
      onChange={onChange}
      me={viewer.userId}
      members={viewer.members}
    />
  );
}

/** 車站在目前視角的狀態、首次／最近造訪與「登記造訪」（UI_SPEC §1 車站 Bottom Sheet 摘要） */
function StationRecord({
  station,
  statusState,
  onRecorded,
}: {
  station: MapStation;
  statusState: StatusState;
  onRecorded: () => void;
}) {
  const [open, setOpen] = useState(false);
  const viewer = useViewer();
  if (!viewer) return null;
  const me = viewer.userId;
  const members: MemberOption[] = viewer.members;
  const entry = statusState.state === "loaded" ? statusState.byCode.get(station.code) : undefined;
  const status: StationStatus = entry?.status ?? "unvisited";
  return (
    <div className="mt-3 space-y-2" data-testid={`station-record-${station.code}`}>
      {statusState.state === "loading" && (
        <p className="text-sm text-muted-foreground">正在載入造訪狀態…</p>
      )}
      {statusState.state === "loaded" && (
        <div className="space-y-1">
          <StationStatusBadge status={status} />
          {entry && entry.visitCount > 0 && (
            <p className="text-sm text-muted-foreground">
              造訪 {entry.visitCount} 次
              {entry.firstOn &&
                `｜首次 ${formatFuzzyDate(entry.firstOn, entry.firstPrecision ?? "day")}`}
              {entry.lastOn &&
                entry.visitCount > 1 &&
                `｜最近 ${formatFuzzyDate(entry.lastOn, entry.lastPrecision ?? "day")}`}
            </p>
          )}
        </div>
      )}
      {open ? (
        <QuickVisitForm
          station={{
            code: station.code,
            nameZh: station.nameZh,
            systemName: station.systemName,
            sites: station.sites,
          }}
          members={members}
          me={me}
          onDone={() => {
            setOpen(false);
            onRecorded();
          }}
          onCancel={() => setOpen(false)}
        />
      ) : (
        <Button className="h-11" onClick={() => setOpen(true)}>
          登記造訪
        </Button>
      )}
    </div>
  );
}

function StationList({
  data,
  hiddenSystems,
  onPick,
}: {
  data: MapData;
  hiddenSystems: ReadonlySet<string>;
  onPick: (code: string) => void;
}) {
  return (
    <div className="absolute inset-0 overflow-y-auto bg-background px-4 pt-20 pb-4 md:pr-[396px]">
      <h2 className="text-lg font-bold">車站列表</h2>
      <p className="mb-3 text-sm text-muted-foreground">
        依鐵道系統分組；選擇車站會回到地圖並開啟車站資訊。
      </p>
      {data.systems
        .filter((s) => s.stationCount > 0 && !hiddenSystems.has(s.code))
        .map((sys) => (
          <section key={sys.code} aria-labelledby={`list-${sys.code}`} className="mb-4">
            <h3 id={`list-${sys.code}`} className="mb-1 font-medium">
              {sys.nameZh}（{sys.stationCount} 站）
            </h3>
            <ul className="grid grid-cols-2 gap-1 sm:grid-cols-3 lg:grid-cols-4">
              {data.stations
                .filter((s) => s.system === sys.code)
                .map((s) => (
                  <li key={s.code}>
                    <button
                      type="button"
                      className="min-h-11 w-full rounded-md px-2 text-left text-sm hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none"
                      onClick={() => onPick(s.code)}
                    >
                      {s.nameZh}
                    </button>
                  </li>
                ))}
            </ul>
          </section>
        ))}
    </div>
  );
}
