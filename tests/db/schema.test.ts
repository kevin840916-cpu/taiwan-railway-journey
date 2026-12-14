// 驗收 2-1、2-2、2-9 與 BR-40 的資料庫層約束（虛構資料，交易內執行後回復）。
import { afterAll, describe, expect, it } from "vitest";
import { listMigrations } from "../../scripts/db/reset.mts";
import { TEST_SYSTEM } from "../fixtures/fictional-network.mts";
import {
  asRole,
  closeClient,
  expectSqlError,
  getClient,
  insertTestFixtures,
  withRollback,
} from "./helpers.mts";

afterAll(closeClient);

const RAIL_TABLES = [
  "operators",
  "systems",
  "lines",
  "station_groups",
  "stations",
  "station_sites",
  "station_aliases",
  "line_stations",
  "segments",
  "line_segments",
  "segment_supersessions",
  "line_shapes",
];
const OPS_TABLES = ["data_sources", "import_runs", "source_records", "data_revisions"];

async function insertStation(c: Awaited<ReturnType<typeof getClient>>, code: string) {
  const { rows } = await c.query<{ id: string }>(
    `insert into rail.stations (code, system_id, name_zh, confidence)
     select $1, id, '虛構站', 'A' from rail.systems where code = $2 returning id`,
    [code, TEST_SYSTEM],
  );
  return rows[0].id;
}

describe("2-1 Migration 從空資料庫套用", () => {
  it("global setup 已連續重建兩次，所有資料表存在", async () => {
    const c = await getClient();
    expect((await listMigrations()).length).toBeGreaterThanOrEqual(4);
    const { rows } = await c.query<{ schemaname: string; tablename: string }>(
      `select schemaname, tablename from pg_tables where schemaname in ('rail', 'ops')`,
    );
    const names = rows.map((r) => `${r.schemaname}.${r.tablename}`);
    for (const t of RAIL_TABLES) expect(names).toContain(`rail.${t}`);
    for (const t of OPS_TABLES) expect(names).toContain(`ops.${t}`);
  });

  it("系統種子只含資料來源、業者與系統，沒有任何車站、站序或路段", async () => {
    const c = await getClient();
    const count = async (t: string) =>
      Number((await c.query(`select count(*) from ${t}`)).rows[0].count);
    expect(await count("ops.data_sources")).toBeGreaterThan(0);
    expect(await count("rail.systems")).toBe(12);
    for (const t of [
      "rail.stations",
      "rail.station_sites",
      "rail.line_stations",
      "rail.segments",
      "rail.lines",
    ]) {
      expect(await count(t)).toBe(0);
    }
  });
});

describe("2-2 權限", () => {
  it("authenticated 可讀 rail，但不能寫入", async () => {
    await withRollback(async (c) => {
      const read = await asRole(c, "authenticated", "select code from rail.systems");
      expect(read.ok && read.rows.length).toBe(12);
      const write = await asRole(
        c,
        "authenticated",
        `update rail.systems set name_zh = 'x' where code = 'tra' returning id`,
      );
      expect(write.ok).toBe(false);
    });
  });

  it("anon 讀不到 rail 與 ops", async () => {
    await withRollback(async (c) => {
      for (const sql of [
        "select 1 from rail.systems limit 1",
        "select 1 from ops.data_sources limit 1",
      ]) {
        const res = await asRole(c, "anon", sql);
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.error).toMatch(/permission denied/);
      }
    });
  });

  it("authenticated 讀不到 ops（不經 API 暴露）", async () => {
    await withRollback(async (c) => {
      for (const t of OPS_TABLES) {
        const res = await asRole(c, "authenticated", `select 1 from ops.${t} limit 1`);
        expect(res.ok, t).toBe(false);
      }
    });
  });

  it("service_role 可寫 rail 與 ops（匯入程序）", async () => {
    await withRollback(async (c) => {
      const res = await asRole(
        c,
        "service_role",
        `insert into ops.data_sources (code, name, license, default_confidence)
         values ('test-role-check', '測試', '測試', 'A') returning id`,
      );
      expect(res.ok).toBe(true);
    });
  });

  it("rail 每張表都啟用 RLS", async () => {
    const c = await getClient();
    const { rows } = await c.query<{ relname: string; relrowsecurity: boolean }>(
      `select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname in ('rail', 'ops') and c.relkind = 'r'`,
    );
    expect(rows.length).toBe(RAIL_TABLES.length + OPS_TABLES.length);
    for (const r of rows) expect(r.relrowsecurity, r.relname).toBe(true);
  });
});

describe("2-9 站址約束", () => {
  it("每站至多一個 current 站址", async () => {
    await withRollback(async (c) => {
      await insertTestFixtures(c);
      const id = await insertStation(c, "test-metro-s1");
      const site = `insert into rail.station_sites (station_id, site_role, location_precision, confidence)
                    values ($1, $2, 'unknown', 'C')`;
      await c.query(site, [id, "current"]);
      await c.query(site, [id, "former"]);
      await c.query(site, [id, "former"]);
      expect(await expectSqlError(c, site, [id, "current"])).toMatch(
        /station_sites_one_current_idx/,
      );
    });
  });

  it("位置不明 ⇔ geom 為 NULL", async () => {
    await withRollback(async (c) => {
      await insertTestFixtures(c);
      const id = await insertStation(c, "test-metro-s2");
      const err1 = await expectSqlError(
        c,
        `insert into rail.station_sites (station_id, site_role, location_precision, confidence)
         values ($1, 'current', 'exact', 'A')`,
        [id],
      );
      expect(err1).toMatch(/check constraint/);
      const err2 = await expectSqlError(
        c,
        `insert into rail.station_sites (station_id, site_role, geom, location_precision, confidence)
         values ($1, 'current', extensions.st_makepoint(121, 24)::extensions.geography, 'unknown', 'A')`,
        [id],
      );
      expect(err2).toMatch(/check constraint/);
    });
  });
});

describe("BR-40 主資料保護", () => {
  it("車站 code 不可變更，格式受限", async () => {
    await withRollback(async (c) => {
      await insertTestFixtures(c);
      const id = await insertStation(c, "test-metro-s3");
      expect(
        await expectSqlError(c, `update rail.stations set code = 'test-metro-new' where id = $1`, [
          id,
        ]),
      ).toMatch(/code 不可變更/);
      expect(
        await expectSqlError(
          c,
          `insert into rail.stations (code, system_id, name_zh, confidence)
           select 'Bad Code', id, 'x', 'A' from rail.systems limit 1`,
        ),
      ).toMatch(/check constraint/);
    });
  });

  it("路段端點以 uuid 排序正規化，且沒有長度時必須標記 none", async () => {
    await withRollback(async (c) => {
      await insertTestFixtures(c);
      const a = await insertStation(c, "test-metro-s4");
      const b = await insertStation(c, "test-metro-s5");
      const [lo, hi] = [a, b].sort();
      const sys = `(select id from rail.systems where code = '${TEST_SYSTEM}')`;
      expect(
        await expectSqlError(
          c,
          `insert into rail.segments (system_id, station_a_id, station_b_id, confidence) values (${sys}, $1, $2, 'A')`,
          [hi, lo],
        ),
      ).toMatch(/check constraint/);
      expect(
        await expectSqlError(
          c,
          `insert into rail.segments (system_id, station_a_id, station_b_id, length_m, confidence)
           values (${sys}, $1, $2, 100, 'A')`,
          [lo, hi],
        ),
      ).toMatch(/check constraint/);
    });
  });

  it("被路段引用的車站不可刪除", async () => {
    await withRollback(async (c) => {
      await insertTestFixtures(c);
      const [lo, hi] = [
        await insertStation(c, "test-metro-s6"),
        await insertStation(c, "test-metro-s7"),
      ].sort();
      await c.query(
        `insert into rail.segments (system_id, station_a_id, station_b_id, confidence)
         select id, $1, $2, 'A' from rail.systems where code = $3`,
        [lo, hi, TEST_SYSTEM],
      );
      expect(await expectSqlError(c, `delete from rail.stations where id = $1`, [lo])).toMatch(
        /foreign key/,
      );
    });
  });
});
