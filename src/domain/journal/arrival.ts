// 抵達方式（BR-01：不限交通方式都能解鎖；選填，只用於紀錄與統計）。
export const ARRIVAL_MODES = [
  "train",
  "hsr",
  "metro",
  "car",
  "scooter",
  "bicycle",
  "bus",
  "walk",
  "other",
] as const;
export type ArrivalMode = (typeof ARRIVAL_MODES)[number];

export const ARRIVAL_MODE_LABELS: Record<ArrivalMode, string> = {
  train: "火車",
  hsr: "高鐵",
  metro: "捷運",
  car: "汽車",
  scooter: "機車",
  bicycle: "自行車",
  bus: "公車",
  walk: "步行",
  other: "其他",
};

export function arrivalModeLabel(mode: string | null): string | null {
  return mode && mode in ARRIVAL_MODE_LABELS ? ARRIVAL_MODE_LABELS[mode as ArrivalMode] : null;
}
