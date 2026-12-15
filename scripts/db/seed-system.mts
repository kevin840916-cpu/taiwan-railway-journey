// 系統種子：ops.data_sources、rail.operators、rail.systems（冪等 upsert，以 code 為鍵）。
// 不寫入任何車站、座標、站序或里程。
// 用法：DATABASE_URL=... node scripts/db/seed-system.mts
import { readFile } from "node:fs/promises";
import type pg from "pg";
import {
  dataSourcesFileSchema,
  railwaySystemsFileSchema,
} from "../../src/data/schemas/system-seed.ts";
import { connect } from "./connection.mts";

const SEED_DIR = new URL("../../supabase/seed/system/", import.meta.url);

async function readJson(name: string): Promise<unknown> {
  return JSON.parse(await readFile(new URL(name, SEED_DIR), "utf8"));
}

export async function seedSystem(client: pg.ClientBase): Promise<void> {
  const { dataSources } = dataSourcesFileSchema.parse(await readJson("data-sources.json"));
  const { operators, systems } = railwaySystemsFileSchema.parse(
    await readJson("railway-systems.json"),
  );

  for (const s of dataSources) {
    await client.query(
      `insert into ops.data_sources
         (code, name, url, license, license_url, attribution_text, default_confidence,
          access_notes, last_checked_on, sort_order)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       on conflict (code) do update set
         name = excluded.name, url = excluded.url, license = excluded.license,
         license_url = excluded.license_url, attribution_text = excluded.attribution_text,
         default_confidence = excluded.default_confidence, access_notes = excluded.access_notes,
         last_checked_on = excluded.last_checked_on, sort_order = excluded.sort_order`,
      [
        s.code,
        s.name,
        s.url,
        s.license,
        s.licenseUrl,
        s.attributionText,
        s.defaultConfidence,
        s.accessNotes,
        s.lastCheckedOn,
        s.sortOrder,
      ],
    );
  }

  for (const o of operators) {
    await client.query(
      `insert into rail.operators (code, name_zh, website_url)
       values ($1, $2, $3)
       on conflict (code) do update set name_zh = excluded.name_zh, website_url = excluded.website_url`,
      [o.code, o.nameZh, o.websiteUrl],
    );
  }

  for (const s of systems) {
    await client.query(
      `insert into rail.systems (code, operator_id, name_zh, system_type, stamp_style, sort_order)
       values ($1, (select id from rail.operators where code = $2), $3, $4, $5, $6)
       on conflict (code) do update set
         operator_id = excluded.operator_id, name_zh = excluded.name_zh,
         system_type = excluded.system_type, stamp_style = excluded.stamp_style,
         sort_order = excluded.sort_order`,
      [s.code, s.operator, s.nameZh, s.systemType, s.stampStyle, s.sortOrder],
    );
  }

  console.log(
    `系統種子完成：資料來源 ${dataSources.length}、業者 ${operators.length}、系統 ${systems.length}。`,
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const client = await connect();
  try {
    await client.query("begin");
    await seedSystem(client);
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    await client.end();
  }
}
