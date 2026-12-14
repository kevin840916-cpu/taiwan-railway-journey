// 內部系統代碼（D-25）→ TDX 端點。端點路徑照官方 Swagger 規格原文（docs/DATA_SOURCES.md §7）。
// 不含貓空纜車 TRTCMG（D-26）。

export type TdxEndpointSet = {
  station: string;
  /** 高鐵沒有 Line 端點，改由站序推得路線代碼（名稱留空，不自行命名） */
  line: string | null;
  stationOfLine: string;
  s2sDistance: string;
  /** v3 回應的陣列包在哪個欄位 */
  v3Keys?: { station: string; line: string; stationOfLine: string };
};

const V3_KEYS = { station: "Stations", line: "Lines", stationOfLine: "StationOfLines" } as const;

const metro = (code: string): TdxEndpointSet => ({
  station: `/v2/Rail/Metro/Station/${code}`,
  line: `/v2/Rail/Metro/Line/${code}`,
  stationOfLine: `/v2/Rail/Metro/StationOfLine/${code}`,
  s2sDistance: `/v2/Rail/S2SDistance/${code}`,
});

export const TDX_SYSTEMS: Record<string, TdxEndpointSet> = {
  tra: {
    station: "/v3/Rail/TRA/Station",
    line: "/v3/Rail/TRA/Line",
    stationOfLine: "/v3/Rail/TRA/StationOfLine",
    s2sDistance: "/v2/Rail/S2SDistance/TRA",
    v3Keys: V3_KEYS,
  },
  thsr: {
    station: "/v2/Rail/THSR/Station",
    line: null,
    stationOfLine: "/v2/Rail/THSR/StationOfLine",
    s2sDistance: "/v2/Rail/S2SDistance/THSR",
  },
  afr: {
    station: "/v3/Rail/AFR/Station",
    line: "/v3/Rail/AFR/Line",
    stationOfLine: "/v3/Rail/AFR/StationOfLine",
    s2sDistance: "/v2/Rail/S2SDistance/AFR",
    v3Keys: V3_KEYS,
  },
  trtc: metro("TRTC"),
  ntmc: metro("NTMC"),
  ntdlrt: metro("NTDLRT"),
  ntalrt: metro("NTALRT"),
  tymc: metro("TYMC"),
  tmrt: metro("TMRT"),
  krtc: metro("KRTC"),
  klrt: metro("KLRT"),
};

export const TDX_API_BASE = "https://tdx.transportdata.tw/api/basic";
export const TDX_TOKEN_URL =
  "https://tdx.transportdata.tw/auth/realms/TDXConnect/protocol/openid-connect/token";
