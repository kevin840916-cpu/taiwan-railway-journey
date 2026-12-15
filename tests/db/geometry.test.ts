// 驗收 3-10、3-12：路段線型寫入（D-60）。以虛構測試路網與虛構軌道驗證（交易內執行後回復）。
import type pg from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { runImport } from "../../scripts/import/apply.mts";
import type { OsmWay } from "../../scripts/import/geometry/graph.mts";
import {
  applyGeometry,
  computeSegmentGeometries,
  loadGeometryInput,
  type SegmentCollection,
} from "../../scripts/import/geometry/segments.mts";
import { fictionalSnapshot, MERGE_A03_B02, TEST_SYSTEM } from "../fixtures/fictional-network.mts";
import { closeClient, insertTestFixtures, withRollback } from "./helpers.mts";

afterAll(closeClient);

/** 虛構軌道：A 線沿北緯 24.0 向東，B 線沿東經 121.02 南北向，於轉乘站交會 */
const WAYS: OsmWay[] = [
  {
    id: 1,
    nodes: [1, 2, 3],
    geometry: [
      [121.0, 24.0],
      [121.01, 24.0],
      [121.02, 24.0],
    ],
  },
  {
    id: 2,
    nodes: [4, 3, 5],
    geometry: [
      [121.02, 24.02],
      [121.02, 24.0],
      [121.02, 23.98],
    ],
  },
];

async function setup(c: pg.ClientBase) {
  await insertTestFixtures(c);
  await runImport(c, fictionalSnapshot(), { decisions: MERGE_A03_B02, triggeredBy: "test" });
  const input = await loadGeometryInput(c, TEST_SYSTEM);
  const result = computeSegmentGeometries(
    { ...input, ways: WAYS },
    { maxSnapM: 300, maxDetour: 2.5, toleranceM: 5 },
  );
  const collection: SegmentCollection = {
    type: "FeatureCollection",
    properties: {
      system: TEST_SYSTEM,
      osmBaseTimestamp: null,
      fetchedAt: "2026-01-01T00:00:00Z",
      query: "虛構",
      maxSnapM: 300,
      maxDetour: 2.5,
      toleranceM: 5,
      parallelTrackM: 100,
      license: "ODbL",
      attribution: "虛構測試資料",
    },
    features: result.features,
  };
  return { input, result, collection };
}

type SegRow = {
  a: string;
  b: string;
  length_m: number | null;
  length_source: string;
  has_geom: boolean;
};
async function segments(c: pg.ClientBase): Promise<SegRow[]> {
  const { rows } = await c.query<SegRow>(
    `select least(sa.name_zh, sb.name_zh) as a, greatest(sa.name_zh, sb.name_zh) as b,
            g.length_m, g.length_source, g.geom is not null as has_geom
       from rail.segments g
       join rail.systems y on y.id = g.system_id
       join rail.stations sa on sa.id = g.station_a_id
       join rail.stations sb on sb.id = g.station_b_id
      where y.code = $1`,
    [TEST_SYSTEM],
  );
  return rows;
}
const find = (rows: SegRow[], x: string, y: string) =>
  rows.find((r) => [r.a, r.b].sort().join() === [x, y].sort().join());
const revisionCount = async (c: pg.ClientBase) =>
  Number(
    (await c.query(`select count(*) from ops.data_revisions where reason = 'OSM 路段線型（D-60）'`))
      .rows[0].count,
  );

describe("3-10／3-12 路段線型寫入", () => {
  it("沒有座標的車站列為失敗；其餘路段都有線型", async () => {
    await withRollback(async (c) => {
      const { input, result } = await setup(c);
      expect(input.segments).toHaveLength(5);
      expect(result.features).toHaveLength(4);
      expect(result.failures).toEqual([expect.objectContaining({ reason: "車站沒有座標" })]);
    });
  });

  it("官方里程不覆寫；沒有里程的路段補上 geometry 長度；失敗路段維持原狀", async () => {
    await withRollback(async (c) => {
      const { collection } = await setup(c);
      const out = await applyGeometry(c, collection, "test/segments.geojson");
      expect(out.stats).toMatchObject({
        geomSet: 4,
        lengthAdded: 1,
        unchanged: 0,
        officialKept: 3,
      });
      expect(out.missingInSource).toHaveLength(1);

      const rows = await segments(c);
      expect(find(rows, "虛構甲站", "虛構乙站")).toMatchObject({
        length_m: 1200,
        length_source: "official",
        has_geom: true,
      });
      expect(find(rows, "虛構戊站", "虛構轉乘站")).toMatchObject({
        length_m: 2200,
        length_source: "official",
        has_geom: true,
      });
      const estimated = find(rows, "虛構己站", "虛構轉乘站")!;
      expect(estimated).toMatchObject({ length_source: "geometry", has_geom: true });
      // 北緯 24° 附近 0.02° 緯度約 2,224 公尺
      expect(estimated.length_m).toBeGreaterThan(2200);
      expect(estimated.length_m).toBeLessThan(2250);
      expect(find(rows, "虛構丁站", "虛構轉乘站")).toMatchObject({
        length_m: null,
        length_source: "none",
        has_geom: false,
      });
      expect(await revisionCount(c)).toBe(4);
    });
  });

  it("重跑 0 變更、不新增修訂；線型方向相反也視為相同", async () => {
    await withRollback(async (c) => {
      const { collection } = await setup(c);
      await applyGeometry(c, collection, "test/segments.geojson");
      const again = await applyGeometry(c, collection, "test/segments.geojson");
      expect(again.stats).toMatchObject({ geomSet: 0, lengthAdded: 0, unchanged: 4 });

      const reversed: SegmentCollection = {
        ...collection,
        features: collection.features.map((f) => ({
          ...f,
          geometry: { ...f.geometry, coordinates: [...f.geometry.coordinates].reverse() },
        })),
      };
      const third = await applyGeometry(c, reversed, "test/segments.geojson");
      expect(third.stats.unchanged).toBe(4);
      expect(await revisionCount(c)).toBe(4);
    });
  });

  it("線型檔有資料庫不存在的路段時拒絕寫入", async () => {
    await withRollback(async (c) => {
      const { collection } = await setup(c);
      const bad: SegmentCollection = {
        ...collection,
        features: [
          {
            ...collection.features[0],
            properties: { ...collection.features[0].properties, a: "test-metro-nope" },
          },
        ],
      };
      await expect(applyGeometry(c, bad, "test/segments.geojson")).rejects.toThrow(
        "線型檔的路段在資料庫中不存在",
      );
    });
  });
});
