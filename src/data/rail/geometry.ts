// 路段線型（D-60）：靜態檔放在 public/data/，檔名含內容雜湊並記在 manifest。
// 本檔只在伺服器端使用；瀏覽器端的取得函式在 geometry-fetch.ts（避免把 manifest 打包進前端）。
import manifest from "./generated/manifest.json";

/** 線型檔網址（伺服器端讀 manifest 後傳給地圖） */
export const RAIL_GEOMETRY_URL = `/data/${manifest.geometry.file}`;
