import "server-only";
// 路線頁用的私人進度：每個請求只查一次（React cache），各卡片各自放在 Suspense 內讀取。
// 一律以使用者的預設視角計算（BR-53）；不是成員時回傳 null，畫面就不顯示進度。
import { cache } from "react";
import { viewLabel, type ViewQuery } from "@/domain/journal/view";
import {
  getLineCompletion,
  getMileage,
  getStationStatuses,
  getSystemCompletion,
  type StationStatusKey,
} from "./records";
import { getViewer } from "./viewer";

export type ViewInfo = { label: string; query: ViewQuery };

const member = async () => {
  const v = await getViewer();
  return v.kind === "member" ? v : null;
};

export const loadSystemProgress = cache(async () => {
  const v = await member();
  if (!v) return null;
  const r = await getSystemCompletion(v, v.defaultView);
  return { ...r, view: { label: viewLabel(v.defaultView, v.userId, v.members), query: r.query } };
});

export const loadLineProgress = cache(async () => {
  const v = await member();
  if (!v) return null;
  const r = await getLineCompletion(v, v.defaultView);
  return { ...r, view: { label: viewLabel(v.defaultView, v.userId, v.members), query: r.query } };
});

export const loadStatusMap = cache(async () => {
  const v = await member();
  if (!v) return null;
  const r = await getStationStatuses(v, v.defaultView);
  return {
    byCode: new Map<string, StationStatusKey>(r.stations.map((s) => [s.code, s.status])),
    view: { label: viewLabel(v.defaultView, v.userId, v.members), query: r.query },
  };
});

export const loadMileage = cache(async () => {
  const v = await member();
  if (!v) return null;
  return {
    mileage: await getMileage(v, v.defaultView),
    label: viewLabel(v.defaultView, v.userId, v.members),
  };
});
