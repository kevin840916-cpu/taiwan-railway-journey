// 鐵道主資料靜態匯出（D-53）：容器內資料庫 → src/data/rail/generated/（進版控，網站直接讀取）。
//
//   npm run export:rail            重新產生 rail-network.json 與 manifest.json
//   npm run export:rail -- --check 只比對，不寫檔；內容與資料庫不同時以非 0 結束（CI 或提交前檢查用）
//
// 輸出穩定排序、座標 6 位小數、每筆資料一行，可重現也方便看差異。
// 只匯出公開的鐵道主資料；不含任何私人紀錄（私人資料表在 Phase 4 才建立）。
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import type pg from "pg";
import { connect } from "../db/connection.mts";

export const OUT_DIR = "src/data/rail/generated";

const round6 = (n: number | null) => (n === null ? null : Math.round(n * 1e6) / 1e6);

export async function collectRailNetwork(client: pg.ClientBase) {
  const q = async <T,>(sql: string) => (await client.query<T & pg.QueryResultRow>(sql)).rows;

  const operators = await q<{
    code: string;
    nameZh: string;
    nameEn: string | null;
    websiteUrl: string | null;
  }>(
    `select code, name_zh as "nameZh", name_en as "nameEn", website_url as "websiteUrl" from rail.operators order by code`,
  );
  const systems = await q<{
    code: string;
    operator: string;
    nameZh: string;
    nameEn: string | null;
    type: string;
    stampStyle: string;
    historicalOnly: boolean;
    sortOrder: number;
  }>(
    `select y.code, o.code as operator, y.name_zh as "nameZh", y.name_en as "nameEn", y.system_type as type,
            y.stamp_style as "stampStyle", y.is_historical_only as "historicalOnly", y.sort_order as "sortOrder"
       from rail.systems y join rail.operators o on o.id = y.operator_id
      order by y.sort_order, y.code`,
  );
  const lineRows = await q<{
    id: string;
    system: string;
    code: string;
    nameZh: string;
    nameEn: string | null;
    color: string | null;
    kind: string;
    isLoop: boolean;
    status: string;
    sortOrder: number;
  }>(
    `select l.id, y.code as system, l.code, l.name_zh as "nameZh", l.name_en as "nameEn", l.color,
            l.line_kind as kind, l.is_loop as "isLoop", l.status, l.sort_order as "sortOrder"
       from rail.lines l join rail.systems y on y.id = l.system_id
      order by y.sort_order, l.sort_order, l.code`,
  );
  const seqRows = await q<{
    lineId: string;
    variant: string;
    seq: number;
    station: string;
    km: string | null;
  }>(
    `select ls.line_id as "lineId", ls.variant, ls.seq, s.code as station, ls.km_marker::text as km
       from rail.line_stations ls join rail.stations s on s.id = ls.station_id
      where ls.valid_to is null
      order by ls.line_id, (ls.variant <> 'main'), ls.variant, ls.seq`,
  );
  const lines = lineRows.map(({ id, ...l }) => {
    const variants = new Map<string, { stations: string[]; km: (number | null)[] }>();
    for (const r of seqRows.filter((x) => x.lineId === id)) {
      const v = variants.get(r.variant) ?? { stations: [], km: [] };
      v.stations.push(r.station);
      v.km.push(r.km === null ? null : Number(r.km));
      variants.set(r.variant, v);
    }
    return {
      ...l,
      variants: [...variants].map(([variant, v]) => ({
        id: variant,
        stations: v.stations,
        ...(v.km.some((k) => k !== null) ? { km: v.km } : {}),
      })),
    };
  });

  const stationRows = await q<{
    id: string;
    code: string;
    system: string;
    nameZh: string;
    nameEn: string | null;
    status: string;
    confidence: string;
    group: string | null;
    sources: string[];
  }>(
    `select s.id, s.code, y.code as system, s.name_zh as "nameZh", s.name_en as "nameEn",
            s.operational_status as status, s.confidence, g.code as "group",
            coalesce((select array_agg(distinct d.code order by d.code)
                        from ops.source_records sr join ops.data_sources d on d.id = sr.source_id
                       where sr.entity_type = 'station' and sr.entity_id = s.id), '{}') as sources
       from rail.stations s
       join rail.systems y on y.id = s.system_id
       left join rail.station_groups g on g.id = s.group_id
      order by y.sort_order, s.code`,
  );
  const siteRows = await q<{
    stationId: string;
    role: string;
    label: string | null;
    lon: number | null;
    lat: number | null;
    precision: string;
    address: string | null;
    preservation: string;
    access: string;
    confidence: string;
  }>(
    `select ss.station_id as "stationId", ss.site_role as role, ss.label,
            extensions.st_x(ss.geom::extensions.geometry) as lon, extensions.st_y(ss.geom::extensions.geometry) as lat,
            ss.location_precision as precision, ss.address, ss.preservation_status as preservation,
            ss.access_status as access, ss.confidence
       from rail.station_sites ss
      order by ss.station_id, (ss.site_role <> 'current'), ss.valid_from nulls first, ss.id`,
  );
  const aliasRows = await q<{ stationId: string; name: string; type: string }>(
    `select station_id as "stationId", name, alias_type as type from rail.station_aliases order by station_id, alias_type, name`,
  );
  const stations = stationRows.map(({ id, ...s }) => {
    const roleCount = new Map<string, number>();
    const sites = siteRows
      .filter((x) => x.stationId === id)
      .map(({ lon, lat, ...rest }) => {
        const { stationId, ...site } = rest;
        void stationId;
        // 站址沒有永久代碼：以角色＋序號作為網址用的 key（current、former-1…）
        const n = (roleCount.get(site.role) ?? 0) + 1;
        roleCount.set(site.role, n);
        return {
          key: site.role === "current" && n === 1 ? "current" : `${site.role}-${n}`,
          ...site,
          lon: round6(lon),
          lat: round6(lat),
        };
      });
    const aliases = aliasRows
      .filter((a) => a.stationId === id)
      .map(({ name, type }) => ({ name, type }));
    return { ...s, sites, ...(aliases.length ? { aliases } : {}) };
  });

  const groups = (
    await q<{
      code: string;
      nameZh: string;
      nameEn: string | null;
      lon: number | null;
      lat: number | null;
    }>(
      `select code, name_zh as "nameZh", name_en as "nameEn",
              extensions.st_x(display_geom::extensions.geometry) as lon, extensions.st_y(display_geom::extensions.geometry) as lat
         from rail.station_groups order by code`,
    )
  ).map((g) => ({
    ...g,
    lon: round6(g.lon),
    lat: round6(g.lat),
    stations: stations.filter((s) => s.group === g.code).map((s) => s.code),
  }));

  const segments = await q<{
    system: string;
    a: string;
    b: string;
    lengthM: number | null;
    lengthSource: string | null;
  }>(
    `select y.code as system, sa.code as a, sb.code as b, sg.length_m as "lengthM", sg.length_source as "lengthSource"
       from rail.segments sg
       join rail.systems y on y.id = sg.system_id
       join rail.stations sa on sa.id = sg.station_a_id
       join rail.stations sb on sb.id = sg.station_b_id
      where not sg.is_superseded
      order by y.sort_order, sa.code, sb.code`,
  );

  return { operators, systems, lines, stations, groups, segments };
}

export type RailNetworkExport = Awaited<ReturnType<typeof collectRailNetwork>>;

/** 頂層每個陣列一筆一行：檔案小、差異清楚、輸出可重現。 */
export function serializeNetwork(network: RailNetworkExport): string {
  const parts = Object.entries(network).map(
    ([key, rows]) =>
      `  ${JSON.stringify(key)}: [\n${rows.map((r) => `    ${JSON.stringify(r)}`).join(",\n")}\n  ]`,
  );
  return `{\n${parts.join(",\n")}\n}\n`;
}

async function collectManifest(client: pg.ClientBase, network: RailNetworkExport, sha256: string) {
  // dry-run 的批次會隨交易回復，留在資料庫的都是實際寫入（--apply）的批次
  const runs = await client.query<{
    source: string;
    system: string | null;
    finishedAt: Date;
    sourceSha256: string | null;
  }>(
    `select distinct on (d.code, r.params->>'system')
            d.code as source, r.params->>'system' as system, r.finished_at as "finishedAt",
            coalesce(r.params->'sourceMeta'->>'sha256', r.source_snapshot_hash) as "sourceSha256"
       from ops.import_runs r join ops.data_sources d on d.id = r.source_id
      where r.status = 'succeeded'
      order by d.code, r.params->>'system', r.finished_at desc`,
  );
  return {
    file: "rail-network.json",
    sha256,
    counts: {
      systems: network.systems.length,
      lines: network.lines.length,
      stations: network.stations.length,
      groups: network.groups.length,
      segments: network.segments.length,
      segmentsWithoutLength: network.segments.filter((s) => s.lengthM === null).length,
      aliases: network.stations.reduce((n, s) => n + (s.aliases?.length ?? 0), 0),
    },
    stationsBySystem: Object.fromEntries(
      network.systems.map((y) => [
        y.code,
        network.stations.filter((s) => s.system === y.code).length,
      ]),
    ),
    latestAppliedImports: runs.rows.map((r) => ({
      ...r,
      finishedAt: r.finishedAt?.toISOString() ?? null,
    })),
  };
}

async function main() {
  const { values } = parseArgs({ options: { check: { type: "boolean", default: false } } });
  const client = await connect();
  try {
    const network = await collectRailNetwork(client);
    const body = serializeNetwork(network);
    const sha256 = createHash("sha256").update(body).digest("hex");
    const target = join(OUT_DIR, "rail-network.json");
    const current = await readFile(target, "utf8").catch(() => null);
    if (values.check) {
      if (current !== body) {
        console.error(`${target} 與資料庫不一致，請執行 npm run export:rail`);
        process.exitCode = 1;
      } else console.log(`${target} 與資料庫一致（sha256 ${sha256.slice(0, 12)}）`);
      return;
    }
    if (current === body) {
      console.log(`沒有變更（sha256 ${sha256.slice(0, 12)}）`);
      return;
    }
    await mkdir(OUT_DIR, { recursive: true });
    await writeFile(target, body);
    const manifest = await collectManifest(client, network, sha256);
    await writeFile(join(OUT_DIR, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
    console.log(
      `已匯出 ${target}：系統 ${manifest.counts.systems}、路線 ${manifest.counts.lines}、車站 ${manifest.counts.stations}、` +
        `群組 ${manifest.counts.groups}、路段 ${manifest.counts.segments}（${(body.length / 1024).toFixed(0)} KB）`,
    );
  } finally {
    await client.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
