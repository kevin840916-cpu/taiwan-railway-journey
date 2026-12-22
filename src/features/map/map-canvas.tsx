"use client";

// MapLibre 地圖畫布（只在瀏覽器載入，next/dynamic ssr: false）。
// 路線先以站與站之間的直線顯示，路段線型檔（D-60）在地圖載入後取得並替換為實際走向；
// 沒有線型的路段以虛線示意。車站依目前視角的狀態上色（Phase 4），未登入時一律為未造訪。
import { useEffect, useLayoutEffect, useRef } from "react";
import {
  getVersion,
  Map as MlMap,
  NavigationControl,
  setWorkerUrl,
  type GeoJSONSource,
  type StyleSpecification,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { fetchRailGeometry } from "@/data/rail/geometry-fetch";
import { assembleLine, indexSegmentShapes, type Position } from "@/domain/rail/line-geometry";
import type { MapData } from "./map-data";

// Worker 檔由 scripts/copy-maplibre-worker.mjs 在建置前複製到 public/vendor/
setWorkerUrl(`/vendor/maplibre-gl-worker-${getVersion()}.mjs`);

export const BASEMAP_STYLE_URL = "https://tiles.openfreemap.org/styles/positron";
const TAIWAN_BOUNDS: [[number, number], [number, number]] = [
  [119.9, 21.85],
  [122.05, 25.35],
];
const LABEL_FONT = ["Noto Sans Regular"];
const RAIL_SOURCES = ["rail-lines", "rail-lines-approx", "rail-stations", "rail-groups"] as const;

/** 路段線型的載入結果：loaded 時附上仍以直線示意的路段數 */
export type GeometryStatus = { state: "loaded"; approximate: number } | { state: "failed" };

export type FocusTarget = { lon: number; lat: number; zoom: number; key: number };

/** 車站代碼 → 狀態（unvisited／passed／unlocked）；null 表示尚未載入 */
export type StatusMap = ReadonlyMap<string, string>;

type RailMap = MlMap & { __railData?: MapData; __railStatuses?: StatusMap | null };

type Props = {
  data: MapData;
  statuses: StatusMap | null;
  hiddenSystems: ReadonlySet<string>;
  selected: { kind: "station" | "group"; code: string } | null;
  focus: FocusTarget | null;
  onSelect: (sel: { kind: "station" | "group"; code: string }) => void;
  onBasemapError: () => void;
  onReady: () => void;
  onGeometry: (status: GeometryStatus) => void;
};

function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** 底圖無法載入時使用的純色樣式（驗收 3-7：鐵道圖層照常顯示） */
function fallbackStyle(): StyleSpecification {
  return {
    version: 8,
    sources: {},
    layers: [
      {
        id: "background",
        type: "background",
        paint: { "background-color": cssVar("--brand-canvas") },
      },
    ],
  };
}

async function loadBasemapStyle(): Promise<StyleSpecification | null> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    const res = await fetch(BASEMAP_STYLE_URL, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const style = (await res.json()) as StyleSpecification;
    // 底圖標籤改為只顯示當地名稱（台灣為繁體中文），不顯示拉丁轉寫
    for (const layer of style.layers) {
      if (layer.type === "symbol" && layer.layout?.["text-field"]) {
        layer.layout["text-field"] = ["coalesce", ["get", "name:zh-Hant"], ["get", "name"]];
      }
    }
    return style;
  } catch {
    return null;
  }
}

function capsuleImage(n: number, fill: string, stroke: string): ImageData {
  const ratio = 2;
  const w = (12 + n * 9) * ratio;
  const h = 16 * ratio;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.5 * ratio;
  ctx.beginPath();
  ctx.roundRect(ctx.lineWidth / 2, ctx.lineWidth / 2, w - ctx.lineWidth, h - ctx.lineWidth, h / 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = stroke;
  for (let i = 0; i < n; i++) {
    ctx.beginPath();
    ctx.arc((10 + i * 9) * ratio, h / 2, 2.5 * ratio, 0, Math.PI * 2);
    ctx.fill();
  }
  return ctx.getImageData(0, 0, w, h);
}

type LineFeature = {
  type: "Feature";
  properties: { system: string; line: string; name: string };
  geometry: { type: "LineString"; coordinates: Position[] };
};
const lineFeature = (l: MapData["lines"][number], coordinates: Position[]): LineFeature => ({
  type: "Feature",
  properties: { system: l.system, line: l.line, name: l.nameZh },
  geometry: { type: "LineString", coordinates },
});

/** 依路段線型組出實際走向（traced）與仍以直線示意的路段（approximate） */
function tracedLines(data: MapData, segments: Parameters<typeof indexSegmentShapes>[0]) {
  const index = indexSegmentShapes(segments);
  const pos = new Map(data.stations.map((s) => [s.code, [s.lon, s.lat] as Position]));
  const traced: LineFeature[] = [];
  const approximate: LineFeature[] = [];
  for (const l of data.lines) {
    const r = assembleLine(l.stations, (c) => pos.get(c), index);
    for (const c of r.traced) traced.push(lineFeature(l, c));
    for (const c of r.approximate) approximate.push(lineFeature(l, c));
  }
  return {
    traced: { type: "FeatureCollection" as const, features: traced },
    approximate: { type: "FeatureCollection" as const, features: approximate },
  };
}

function geojson(data: MapData, statuses: StatusMap | null = null) {
  const systemOf = new Map(data.stations.map((s) => [s.code, s.system]));
  return {
    lines: {
      type: "FeatureCollection" as const,
      features: data.lines.map((l) => lineFeature(l, l.coordinates)),
    },
    // 轉乘群組的成員改以群組膠囊顯示，不重複畫點
    stations: {
      type: "FeatureCollection" as const,
      features: data.stations
        .filter((s) => !s.group)
        .map((s) => ({
          type: "Feature" as const,
          properties: {
            code: s.code,
            system: s.system,
            name: s.nameZh,
            status: statuses?.get(s.code) ?? "unvisited",
          },
          geometry: { type: "Point" as const, coordinates: [s.lon, s.lat] },
        })),
    },
    groups: {
      type: "FeatureCollection" as const,
      features: data.groups.map((g) => {
        const systems = [...new Set(g.stations.map((c) => systemOf.get(c)))];
        return {
          type: "Feature" as const,
          properties: {
            code: g.code,
            name: g.nameZh,
            size: Math.min(g.stations.length, 5),
            systems: `,${systems.join(",")},`,
          },
          geometry: { type: "Point" as const, coordinates: [g.lon, g.lat] },
        };
      }),
    },
  };
}

function addRailLayers(map: MlMap, data: MapData, hasGlyphs: boolean) {
  const ink = cssVar("--brand-ink");
  const surface = cssVar("--brand-surface");
  const ring = cssVar("--brand-rail");
  const unvisited = cssVar("--status-unvisited");
  const passed = cssVar("--status-passed");
  const unlocked = cssVar("--status-unlocked-strong");
  const gj = geojson(data, (map as RailMap).__railStatuses ?? null);

  for (let n = 2; n <= 5; n++) {
    if (!map.hasImage(`capsule-${n}`))
      map.addImage(`capsule-${n}`, capsuleImage(n, surface, ink), { pixelRatio: 2 });
  }
  map.addSource("rail-lines", { type: "geojson", data: gj.lines });
  map.addSource("rail-lines-approx", {
    type: "geojson",
    data: { type: "FeatureCollection", features: [] },
  });
  map.addSource("rail-stations", {
    type: "geojson",
    data: gj.stations,
    cluster: true,
    clusterMaxZoom: 8,
    clusterRadius: 40,
  });
  map.addSource("rail-groups", { type: "geojson", data: gj.groups });

  // 未搭乘路段（DESIGN_SYSTEM §8）：2px、未造訪色 60%
  map.addLayer({
    id: "rail-lines",
    type: "line",
    source: "rail-lines",
    layout: { "line-join": "round", "line-cap": "round" },
    // 3A 尚無「已搭乘」圖層（Phase 4），未搭乘路段用不透明的未造訪色，避免路網在淺色底圖上看不見
    paint: {
      "line-color": unvisited,
      "line-opacity": 1,
      "line-width": ["interpolate", ["linear"], ["zoom"], 6, 2, 12, 3],
    },
  });
  // 沒有線型的路段：同色虛線，表示是兩站直線示意（DESIGN_SYSTEM §8）
  map.addLayer({
    id: "rail-lines-approx",
    type: "line",
    source: "rail-lines-approx",
    paint: {
      "line-color": unvisited,
      "line-opacity": 1,
      "line-width": ["interpolate", ["linear"], ["zoom"], 6, 2, 12, 3],
      "line-dasharray": [2, 2],
    },
  });
  map.addLayer({
    id: "rail-clusters",
    type: "circle",
    source: "rail-stations",
    filter: ["has", "point_count"],
    paint: {
      "circle-color": surface,
      "circle-stroke-color": ink,
      "circle-stroke-width": 1.5,
      "circle-radius": ["step", ["get", "point_count"], 12, 20, 16, 60, 20],
    },
  });
  // 狀態形狀（DESIGN_SYSTEM §2.2）：未造訪＝空心圓、曾經過＝實心古金、已解鎖＝實心森林綠加白色中心點。
  // 已解鎖與曾經過除了顏色還以中心點區分，不只靠顏色（CLAUDE.md §6）。
  map.addLayer({
    id: "rail-stations",
    type: "circle",
    source: "rail-stations",
    filter: ["!", ["has", "point_count"]],
    paint: {
      "circle-color": ["match", ["get", "status"], "unlocked", unlocked, "passed", passed, surface],
      "circle-stroke-color": ink,
      "circle-stroke-width": 1.5,
      "circle-radius": [
        "interpolate",
        ["linear"],
        ["zoom"],
        8,
        ["match", ["get", "status"], "unvisited", 3, 4],
        13,
        ["match", ["get", "status"], "unvisited", 6, 7.5],
      ],
    },
  });
  map.addLayer({
    id: "rail-stations-core",
    type: "circle",
    source: "rail-stations",
    filter: ["all", ["!", ["has", "point_count"]], ["==", ["get", "status"], "unlocked"]],
    paint: {
      "circle-color": surface,
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 8, 1.2, 13, 2.5],
    },
  });
  map.addLayer({
    id: "rail-groups",
    type: "symbol",
    source: "rail-groups",
    layout: {
      "icon-image": ["concat", "capsule-", ["to-string", ["get", "size"]]],
      "icon-allow-overlap": true,
      "icon-size": ["interpolate", ["linear"], ["zoom"], 6, 0.55, 10, 0.8, 13, 1],
    },
  });
  map.addLayer({
    id: "rail-selected",
    type: "circle",
    source: "rail-stations",
    filter: ["==", ["get", "code"], ""],
    paint: {
      "circle-color": "rgba(0,0,0,0)",
      "circle-stroke-color": ring,
      "circle-stroke-width": 3,
      "circle-radius": 10,
    },
  });
  map.addLayer({
    id: "rail-group-selected",
    type: "circle",
    source: "rail-groups",
    filter: ["==", ["get", "code"], ""],
    paint: {
      "circle-color": "rgba(0,0,0,0)",
      "circle-stroke-color": ring,
      "circle-stroke-width": 3,
      "circle-radius": 18,
    },
  });
  // 文字需要圖磚服務的字型檔；底圖無法載入時沒有字型，只畫點不畫字
  if (hasGlyphs) {
    map.addLayer({
      id: "rail-cluster-count",
      type: "symbol",
      source: "rail-stations",
      filter: ["has", "point_count"],
      layout: {
        "text-field": ["get", "point_count_abbreviated"],
        "text-font": LABEL_FONT,
        "text-size": 12,
      },
      paint: { "text-color": ink },
    });
    map.addLayer({
      id: "rail-station-labels",
      type: "symbol",
      source: "rail-stations",
      filter: ["!", ["has", "point_count"]],
      minzoom: 11,
      layout: {
        "text-field": ["get", "name"],
        "text-font": LABEL_FONT,
        "text-size": 12,
        "text-offset": [0, 1.1],
        "text-anchor": "top",
      },
      paint: { "text-color": ink, "text-halo-color": surface, "text-halo-width": 1.5 },
    });
    map.addLayer({
      id: "rail-group-labels",
      type: "symbol",
      source: "rail-groups",
      minzoom: 9,
      layout: {
        "text-field": ["get", "name"],
        "text-font": LABEL_FONT,
        "text-size": 13,
        "text-offset": [0, 1.3],
        "text-anchor": "top",
      },
      paint: { "text-color": ink, "text-halo-color": surface, "text-halo-width": 1.5 },
    });
  }
}

function applySystemFilter(map: MlMap, hidden: ReadonlySet<string>) {
  const list = [...hidden];
  const notHidden = (prop: string) => ["!", ["in", ["get", prop], ["literal", list]]] as const;
  map.setFilter("rail-lines", notHidden("system") as never);
  map.setFilter("rail-lines-approx", notHidden("system") as never);
  // 群聚無法依屬性過濾，改為重新設定資料來源
  const src = map.getSource("rail-stations") as GeoJSONSource | undefined;
  const data = (map as RailMap).__railData;
  if (src && data) {
    const gj = geojson(
      { ...data, stations: data.stations.filter((s) => !hidden.has(s.system)) },
      (map as RailMap).__railStatuses ?? null,
    );
    src.setData(gj.stations);
  }
  // 群組：所有成員系統都被隱藏時才隱藏
  const visibleSystems = (data?.systems ?? []).map((y) => y.code).filter((sys) => !hidden.has(sys));
  map.setFilter(
    "rail-groups",
    (visibleSystems.length
      ? ["any", ...visibleSystems.map((sys) => ["in", `,${sys},`, ["get", "systems"]])]
      : ["==", ["get", "code"], ""]) as never,
  );
}

function applySelection(map: MlMap, selected: Props["selected"]) {
  map.setFilter("rail-selected", [
    "==",
    ["get", "code"],
    selected?.kind === "station" ? selected.code : "",
  ]);
  map.setFilter("rail-group-selected", [
    "==",
    ["get", "code"],
    selected?.kind === "group" ? selected.code : "",
  ]);
}

export default function MapCanvas({
  data,
  statuses,
  hiddenSystems,
  selected,
  focus,
  onSelect,
  onBasemapError,
  onReady,
  onGeometry,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const readyRef = useRef(false);
  const cb = useRef({ onSelect, onBasemapError, onReady, onGeometry });
  const stateRef = useRef({ hiddenSystems, selected, focus, statuses });
  // 最新的 callback 與狀態放進 ref，地圖事件處理器（只建立一次）透過 ref 讀取
  useLayoutEffect(() => {
    cb.current = { onSelect, onBasemapError, onReady, onGeometry };
    stateRef.current = { hiddenSystems, selected, focus, statuses };
  });

  useEffect(() => {
    let disposed = false;
    let map: MlMap | null = null;
    const geometryCtrl = new AbortController();
    (async () => {
      const basemap = await loadBasemapStyle();
      if (disposed || !containerRef.current) return;
      if (!basemap) cb.current.onBasemapError();
      const m = new MlMap({
        container: containerRef.current,
        style: basemap ?? fallbackStyle(),
        bounds: TAIWAN_BOUNDS,
        fitBoundsOptions: { padding: 16 },
        localIdeographFontFamily: '"PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif',
        attributionControl: {
          compact: true,
          // 底圖樣式本身已標示 OpenFreeMap、OpenMapTiles、OpenStreetMap；這裡只補鐵道資料出處
          customAttribution:
            '鐵道資料 © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors（ODbL）、政府資料開放平臺',
        },
        dragRotate: false,
        pitchWithRotate: false,
        cooperativeGestures: false,
      });
      m.touchZoomRotate.disableRotation();
      m.addControl(new NavigationControl({ showCompass: false }), "bottom-right");
      map = m;
      mapRef.current = m;
      (m as RailMap).__railData = data;
      (m as RailMap).__railStatuses = stateRef.current.statuses;

      m.on("error", (e) => {
        const sourceId = (e as { sourceId?: string }).sourceId;
        if (sourceId && !RAIL_SOURCES.includes(sourceId as (typeof RAIL_SOURCES)[number]))
          cb.current.onBasemapError();
      });
      m.on("load", () => {
        addRailLayers(m, data, !!basemap?.glyphs);
        applySystemFilter(m, stateRef.current.hiddenSystems);
        applySelection(m, stateRef.current.selected);
        const f = stateRef.current.focus;
        if (f) m.jumpTo({ center: [f.lon, f.lat], zoom: f.zoom });
        readyRef.current = true;
        cb.current.onReady();
        // 線型檔在地圖第一次完整繪製後才下載，不和底圖圖磚搶頻寬（NFR-01、D-59）
        void fetchRailGeometry(data.geometryUrl, geometryCtrl.signal).then((segments) => {
          if (disposed) return;
          if (!segments) {
            cb.current.onGeometry({ state: "failed" });
            return;
          }
          const t = tracedLines(data, segments);
          (m.getSource("rail-lines") as GeoJSONSource).setData(t.traced);
          (m.getSource("rail-lines-approx") as GeoJSONSource).setData(t.approximate);
          cb.current.onGeometry({ state: "loaded", approximate: t.approximate.features.length });
        });
      });
      const pick = (layer: string, kind: "station" | "group") =>
        m.on("click", layer, (e) => {
          const code = e.features?.[0]?.properties?.code as string | undefined;
          if (code) cb.current.onSelect({ kind, code });
        });
      pick("rail-stations", "station");
      pick("rail-groups", "group");
      m.on("click", "rail-clusters", async (e) => {
        const f = e.features?.[0];
        const id = f?.properties?.cluster_id as number | undefined;
        if (id === undefined || f?.geometry.type !== "Point") return;
        const zoom = await (m.getSource("rail-stations") as GeoJSONSource).getClusterExpansionZoom(
          id,
        );
        m.easeTo({ center: f.geometry.coordinates as [number, number], zoom });
      });
      for (const layer of ["rail-stations", "rail-groups", "rail-clusters"]) {
        m.on("mouseenter", layer, () => (m.getCanvas().style.cursor = "pointer"));
        m.on("mouseleave", layer, () => (m.getCanvas().style.cursor = ""));
      }
    })();
    return () => {
      disposed = true;
      geometryCtrl.abort();
      readyRef.current = false;
      map?.remove();
      mapRef.current = null;
    };
  }, [data]);

  useEffect(() => {
    const map = mapRef.current;
    if (map && readyRef.current) applySystemFilter(map, hiddenSystems);
  }, [hiddenSystems]);

  useEffect(() => {
    const map = mapRef.current;
    if (map && readyRef.current) applySelection(map, selected);
  }, [selected]);

  // 狀態變更（登記、復原、切換視角）時重新設定車站資料
  useEffect(() => {
    const map = mapRef.current as RailMap | null;
    if (!map) return;
    map.__railStatuses = statuses;
    if (readyRef.current) applySystemFilter(map, stateRef.current.hiddenSystems);
  }, [statuses]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focus || !readyRef.current) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const opts = { center: [focus.lon, focus.lat] as [number, number], zoom: focus.zoom };
    if (reduce) map.jumpTo(opts);
    else map.flyTo({ ...opts, duration: 800 });
  }, [focus]);

  // maplibre-gl.css 會把容器設為 position: relative，所以定位放在外層、地圖容器只填滿
  return (
    <div className="absolute inset-0">
      <div ref={containerRef} className="size-full" data-testid="map-canvas" />
    </div>
  );
}
