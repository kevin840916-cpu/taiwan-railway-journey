// 鐵道資料來源與授權顯名（/settings/data/sources，驗收 2-11）。
// 來源：版控的系統種子檔（同一份檔案也由 npm run db:seed 寫入 ops.data_sources）。
// 不直接查詢 ops：ops 不經 API 暴露（SECURITY §4，D-41）。
import seed from "../../../supabase/seed/system/data-sources.json";
import {
  dataSourcesFileSchema,
  type Confidence,
  type DataSourceSeed,
} from "../schemas/system-seed";

export type DataSource = DataSourceSeed;

export const CONFIDENCE_LABELS: Record<Confidence, { label: string; description: string }> = {
  A: { label: "A 官方", description: "官方機關或營運業者發布的結構化資料" },
  B: { label: "B 開放社群", description: "可追溯的開放社群資料，用於補線型與缺漏座標" },
  C: { label: "C 人工考證", description: "人工考證，附可引用來源" },
  D: { label: "D 未證實", description: "只有單一非權威來源，不列入預設分母" },
};

export function listDataSources(): DataSource[] {
  const { dataSources } = dataSourcesFileSchema.parse(seed);
  return [...dataSources].sort((a, b) => a.sortOrder - b.sortOrder);
}

/** 2026-12-14 → 2026 年 12 月 14 日（不經 Date 物件，避免時區位移） */
export function formatIsoDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${y} 年 ${m} 月 ${d} 日`;
}
