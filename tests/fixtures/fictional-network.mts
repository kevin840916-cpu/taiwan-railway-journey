// ⚠️ 虛構測試路網：站名、代碼、座標、里程全部是捏造的測試資料，只用於自動化測試。
// - 永遠不得寫入種子資料或正式資料庫（測試都在交易內執行並回復）。
// - 系統代碼一律以 test- 開頭，資料來源代碼為 test-fixture，避免與正式資料混淆。
import type { NormalizedSnapshotInput } from "../../scripts/import/model.mts";

export const TEST_SYSTEM = "test-metro";
export const TEST_SYSTEM_2 = "test-rail";
export const TEST_SOURCE = "test-fixture";
export const TEST_SOURCE_LOW = "test-fixture-low";

/** 線 A：A01→A02→A03(轉乘)→A04；線 B：B01→B02(轉乘，與 A03 同名)→B03 */
export function fictionalSnapshot(): NormalizedSnapshotInput {
  return {
    sourceCode: TEST_SOURCE,
    systemCode: TEST_SYSTEM,
    sourceMeta: { note: "虛構測試資料" },
    stations: [
      {
        externalId: "A01",
        nameZh: "虛構甲站",
        nameEn: "Fictional A",
        position: { lon: 121.0, lat: 24.0 },
      },
      { externalId: "A02", nameZh: "虛構乙站", position: { lon: 121.01, lat: 24.0 } },
      { externalId: "A03", nameZh: "虛構轉乘站", position: { lon: 121.02, lat: 24.0 } },
      { externalId: "A04", nameZh: "虛構丁站", position: null },
      { externalId: "B01", nameZh: "虛構戊站", position: { lon: 121.02, lat: 24.02 } },
      { externalId: "B02", nameZh: "虛構轉乘站", position: { lon: 121.0201, lat: 24.0001 } },
      { externalId: "B03", nameZh: "虛構己站", position: { lon: 121.02, lat: 23.98 } },
    ],
    lines: [
      { externalId: "LA", nameZh: "虛構 A 線", color: "#123456" },
      { externalId: "LB", nameZh: "虛構 B 線" },
    ],
    lineStations: [
      { lineExternalId: "LA", seq: 1, stationExternalId: "A01", kmMarker: 0 },
      { lineExternalId: "LA", seq: 2, stationExternalId: "A02", kmMarker: 1.2 },
      { lineExternalId: "LA", seq: 3, stationExternalId: "A03", kmMarker: 2.5 },
      { lineExternalId: "LA", seq: 4, stationExternalId: "A04" },
      { lineExternalId: "LB", seq: 1, stationExternalId: "B01" },
      { lineExternalId: "LB", seq: 2, stationExternalId: "B02" },
      { lineExternalId: "LB", seq: 3, stationExternalId: "B03" },
    ],
    distances: [{ fromStationExternalId: "B01", toStationExternalId: "B02", km: 2.2 }],
  };
}

export const MERGE_A03_B02 = { system: TEST_SYSTEM, merge: [["A03", "B02"]], keepSeparate: [] };
