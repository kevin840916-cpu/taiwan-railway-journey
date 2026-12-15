// 轉乘群組（BR-20、BR-21、D-55）：不同系統、位置相近的車站在地圖上群組顯示，但各自保有車站身分。
//
//   npm run import -- groups-candidates   從資料庫列出候選，寫入／合併 data/review/station-groups.yaml
//   npm run import -- groups [--apply]    只寫入 decision: accept 的群組（預設 dry-run）
//
// 候選只是建議：距離近不代表官方轉乘站，名稱不同的候選一律要人工確認。
import { readFile, writeFile } from "node:fs/promises";
import type pg from "pg";
import { parse as parseYaml } from "yaml";
import { z } from "zod";

export const GROUPS_REVIEW_FILE = "data/review/station-groups.yaml";
export const GROUP_MAX_DISTANCE_M = 500;

export type StationPoint = {
  code: string;
  nameZh: string;
  systemCode: string;
  systemName: string;
  systemSort: number;
  lon: number;
  lat: number;
};

export type GroupCandidate = {
  code: string;
  nameZh: string;
  nameMatch: boolean;
  members: { code: string; nameZh: string; systemName: string; distanceM: number }[];
};

/** 比對用站名：臺／台視為相同，去掉括號內副站名與結尾「火車站／車站／站」。 */
export function normalizeStationName(name: string): string {
  let n = name
    .replace(/臺/g, "台")
    .replace(/[（(].*?[)）]/g, "")
    .trim();
  for (const suffix of ["火車站", "車站", "站"]) {
    if (n.endsWith(suffix) && n.length > suffix.length) {
      n = n.slice(0, -suffix.length);
      break;
    }
  }
  return n;
}

/** 兩個站名正規化後相同，或其中一個包含另一個（例如「高鐵桃園」與「桃園」）。 */
export function namesMatch(a: string, b: string): boolean {
  const x = normalizeStationName(a);
  const y = normalizeStationName(b);
  return x === y || x.includes(y) || y.includes(x);
}

function distance(a: StationPoint, b: StationPoint): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const x = toRad(b.lon - a.lon) * Math.cos(toRad((a.lat + b.lat) / 2));
  const y = toRad(b.lat - a.lat);
  return Math.round(6371008.8 * Math.hypot(x, y));
}

const byOrder = (a: StationPoint, b: StationPoint) =>
  a.systemSort - b.systemSort || a.code.localeCompare(b.code);

/**
 * 不同系統、距離 ≤ maxDistanceM 的車站兩兩相連，取連通的整組作為候選。
 * 候選代碼取排序最前（系統 sort_order、車站 code）的成員，例如 `grp-tra-1000`。
 */
export function buildGroupCandidates(
  points: StationPoint[],
  maxDistanceM = GROUP_MAX_DISTANCE_M,
): GroupCandidate[] {
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let r = x;
    while (parent.get(r) !== r) r = parent.get(r)!;
    parent.set(x, r);
    return r;
  };
  for (const p of points) parent.set(p.code, p.code);
  const linked = new Set<string>();
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const a = points[i];
      const b = points[j];
      if (a.systemCode === b.systemCode) continue;
      if (distance(a, b) > maxDistanceM) continue;
      parent.set(find(a.code), find(b.code));
      linked.add(a.code).add(b.code);
    }
  }
  const comps = new Map<string, StationPoint[]>();
  for (const p of points) {
    if (!linked.has(p.code)) continue;
    const root = find(p.code);
    comps.set(root, [...(comps.get(root) ?? []), p]);
  }
  return [...comps.values()]
    .map((members) => {
      const sorted = [...members].sort(byOrder);
      const head = sorted[0];
      return {
        code: `grp-${head.code}`,
        nameZh: normalizeStationName(head.nameZh),
        nameMatch: sorted.every((m) => namesMatch(m.nameZh, head.nameZh)),
        members: sorted.map((m) => ({
          code: m.code,
          nameZh: m.nameZh,
          systemName: m.systemName,
          distanceM: distance(head, m),
        })),
      };
    })
    .sort((a, b) => a.code.localeCompare(b.code));
}

// ---------- 審核檔 ----------

const codeSchema = z.string().regex(/^[a-z0-9-]+$/);

export const groupsReviewSchema = z.object({
  groups: z
    .array(
      z.object({
        code: codeSchema,
        nameZh: z.string().min(1),
        decision: z.enum(["pending", "accept", "reject"]),
        members: z
          .array(z.union([codeSchema, z.object({ code: codeSchema }).passthrough()]))
          .min(1),
      }),
    )
    .default([]),
});

export type GroupsReview = {
  groups: {
    code: string;
    nameZh: string;
    decision: "pending" | "accept" | "reject";
    members: string[];
  }[];
};

export function parseGroupsReview(text: string): GroupsReview {
  const parsed = groupsReviewSchema.parse(parseYaml(text) ?? {});
  const groups = parsed.groups.map((g) => ({
    ...g,
    members: g.members.map((m) => (typeof m === "string" ? m : m.code)),
  }));
  const seen = new Map<string, string>();
  for (const g of groups) {
    if (groups.filter((x) => x.code === g.code).length > 1)
      throw new Error(`群組代碼重複：${g.code}`);
    if (g.decision !== "accept") continue;
    if (g.members.length < 2) throw new Error(`群組 ${g.code} 接受時至少要有 2 座車站`);
    for (const m of g.members) {
      const other = seen.get(m);
      if (other) throw new Error(`車站 ${m} 同時在群組 ${other} 與 ${g.code}`);
      seen.set(m, g.code);
    }
  }
  return { groups };
}

const yamlString = (s: string) => (/^[\p{L}\p{N}-]+$/u.test(s) ? s : JSON.stringify(s));

/** 產生審核檔：已存在的群組（依 code）保留使用者的內容，新的候選加在後面。 */
export function renderGroupsReview(
  candidates: GroupCandidate[],
  existingText: string | null,
): { text: string; added: number; kept: number; stale: string[] } {
  const existing = existingText ? parseGroupsReview(existingText) : { groups: [] };
  const existingCodes = new Set(existing.groups.map((g) => g.code));
  const candidateCodes = new Set(candidates.map((c) => c.code));
  const fresh = candidates.filter((c) => !existingCodes.has(c.code));
  const lines = [
    "# 轉乘群組審核檔（D-55）：不同系統、位置相近的車站在地圖上群組顯示，車站身分仍各自獨立（BR-20、BR-21）。",
    `# 候選由 npm run import -- groups-candidates 產生：不同系統、距離 ≤ ${GROUP_MAX_DISTANCE_M} 公尺的車站相連成一組。`,
    "# 距離近不代表官方轉乘站；標示「名稱不同」的候選請逐一確認。",
    "# 審核方式：",
    "#   decision: accept（寫入）／reject（不寫入）／pending（尚未決定）",
    "#   members：刪掉不屬於這組的車站；nameZh：可改成想顯示的群組名稱；code 寫入後不要改。",
    "# 寫入：npm run import -- groups（dry-run）→ 確認後加 --apply。",
    "groups:",
  ];
  for (const g of existing.groups) {
    lines.push(
      `  - code: ${g.code}`,
      `    nameZh: ${yamlString(g.nameZh)}`,
      `    decision: ${g.decision}`,
      `    members: [${g.members.join(", ")}]`,
    );
  }
  for (const c of fresh) {
    lines.push(
      `  - code: ${c.code} # ${c.nameMatch ? "名稱相符" : "名稱不同：請確認是否為官方轉乘站"}`,
      `    nameZh: ${yamlString(c.nameZh)}`,
      "    decision: pending",
      "    members:",
      ...c.members.map(
        (m) =>
          `      - ${m.code} # ${m.nameZh}（${m.systemName}）${m.distanceM > 0 ? `，距第一站 ${m.distanceM} 公尺` : ""}`,
      ),
    );
  }
  return {
    text: lines.join("\n") + "\n",
    added: fresh.length,
    kept: existing.groups.length,
    stale: existing.groups.map((g) => g.code).filter((c) => !candidateCodes.has(c)),
  };
}

// ---------- 資料庫 ----------

export async function loadStationPoints(client: pg.ClientBase): Promise<StationPoint[]> {
  const { rows } = await client.query<StationPoint>(
    `select s.code, s.name_zh as "nameZh", sy.code as "systemCode", sy.name_zh as "systemName",
            sy.sort_order as "systemSort",
            extensions.st_x(ss.geom::extensions.geometry) as lon,
            extensions.st_y(ss.geom::extensions.geometry) as lat
       from rail.stations s
       join rail.systems sy on sy.id = s.system_id
       join rail.station_sites ss on ss.station_id = s.id and ss.site_role = 'current'
      where ss.geom is not null and s.operational_status <> 'closed'
      order by s.code`,
  );
  return rows;
}

export async function writeGroupCandidates(
  client: pg.ClientBase,
  file = GROUPS_REVIEW_FILE,
): Promise<{ file: string; added: number; kept: number; stale: string[]; total: number }> {
  const candidates = buildGroupCandidates(await loadStationPoints(client));
  const existing = await readFile(file, "utf8").catch((e: NodeJS.ErrnoException) => {
    if (e.code === "ENOENT") return null;
    throw e;
  });
  const out = renderGroupsReview(candidates, existing);
  await writeFile(file, out.text);
  return { file, added: out.added, kept: out.kept, stale: out.stale, total: candidates.length };
}

export type GroupApplyStats = { inserted: number; updated: number; unchanged: number };

/**
 * 依審核檔寫入轉乘群組（只處理 accept）。呼叫端負責交易（dry-run 時回復）。
 * 修訂紀錄的 review_status 記為 approved（使用者已在審核檔接受）。
 */
export async function applyGroups(
  client: pg.ClientBase,
  review: GroupsReview,
): Promise<{ stats: GroupApplyStats; changes: string[] }> {
  const stats: GroupApplyStats = { inserted: 0, updated: 0, unchanged: 0 };
  const changes: string[] = [];
  const revision = async (
    table: string,
    id: string,
    type: string,
    before: unknown,
    after: unknown,
  ) =>
    client.query(
      `insert into ops.data_revisions
         (entity_table, entity_id, change_type, before, after, reason, source_ref, review_status, reviewed_at)
       values ($1, $2, $3, $4, $5, '轉乘群組（使用者於審核檔接受，D-55）', $6, 'approved', now())`,
      [
        table,
        id,
        type,
        before === null ? null : JSON.stringify(before),
        JSON.stringify(after),
        GROUPS_REVIEW_FILE,
      ],
    );

  for (const g of review.groups.filter((x) => x.decision === "accept")) {
    const { rows: members } = await client.query<{
      id: string;
      code: string;
      system_id: string;
      group_id: string | null;
    }>(`select id, code, system_id, group_id from rail.stations where code = any($1)`, [g.members]);
    const missing = g.members.filter((m) => !members.some((r) => r.code === m));
    if (missing.length) throw new Error(`群組 ${g.code} 的車站不存在：${missing.join(", ")}`);
    if (new Set(members.map((m) => m.system_id)).size !== members.length) {
      throw new Error(`群組 ${g.code} 有兩座車站屬於同一系統；同系統共站應在匯入時合併（BR-22）`);
    }

    const centroid = await client.query<{ lon: number; lat: number }>(
      `select round(extensions.st_x(c)::numeric, 6)::float8 as lon, round(extensions.st_y(c)::numeric, 6)::float8 as lat
         from (select extensions.st_centroid(extensions.st_collect(ss.geom::extensions.geometry)) as c
                 from rail.station_sites ss
                where ss.station_id = any($1) and ss.site_role = 'current' and ss.geom is not null) x`,
      [members.map((m) => m.id)],
    );
    const { lon, lat } = centroid.rows[0];
    const after = { code: g.code, nameZh: g.nameZh, lon, lat };

    const found = await client.query<{
      id: string;
      name_zh: string;
      lon: number | null;
      lat: number | null;
    }>(
      `select id, name_zh,
              round(extensions.st_x(display_geom::extensions.geometry)::numeric, 6)::float8 as lon,
              round(extensions.st_y(display_geom::extensions.geometry)::numeric, 6)::float8 as lat
         from rail.station_groups where code = $1`,
      [g.code],
    );
    let groupId: string;
    if (found.rows.length === 0) {
      const ins = await client.query<{ id: string }>(
        `insert into rail.station_groups (code, name_zh, display_geom)
         values ($1, $2, extensions.st_setsrid(extensions.st_makepoint($3, $4), 4326)::extensions.geography)
         returning id`,
        [g.code, g.nameZh, lon, lat],
      );
      groupId = ins.rows[0].id;
      await revision("rail.station_groups", groupId, "insert", null, after);
      stats.inserted += 1;
      changes.push(`新增群組 ${g.code}「${g.nameZh}」`);
    } else {
      const cur = found.rows[0];
      groupId = cur.id;
      if (cur.name_zh !== g.nameZh || cur.lon !== lon || cur.lat !== lat) {
        await client.query(
          `update rail.station_groups
              set name_zh = $2, display_geom = extensions.st_setsrid(extensions.st_makepoint($3, $4), 4326)::extensions.geography
            where id = $1`,
          [groupId, g.nameZh, lon, lat],
        );
        await revision(
          "rail.station_groups",
          groupId,
          "update",
          { code: g.code, nameZh: cur.name_zh, lon: cur.lon, lat: cur.lat },
          after,
        );
        stats.updated += 1;
        changes.push(`更新群組 ${g.code}`);
      } else stats.unchanged += 1;
    }

    for (const m of members) {
      if (m.group_id === groupId) {
        stats.unchanged += 1;
        continue;
      }
      await client.query(`update rail.stations set group_id = $2 where id = $1`, [m.id, groupId]);
      await revision(
        "rail.stations",
        m.id,
        "update",
        { groupId: m.group_id },
        { groupId, groupCode: g.code },
      );
      stats.updated += 1;
      changes.push(`車站 ${m.code} 加入群組 ${g.code}`);
    }
    // 審核檔中已刪掉的成員：移出群組
    const removed = await client.query<{ id: string; code: string }>(
      `select id, code from rail.stations where group_id = $1 and not (code = any($2))`,
      [groupId, g.members],
    );
    for (const r of removed.rows) {
      await client.query(`update rail.stations set group_id = null where id = $1`, [r.id]);
      await revision(
        "rail.stations",
        r.id,
        "update",
        { groupId, groupCode: g.code },
        { groupId: null },
      );
      stats.updated += 1;
      changes.push(`車站 ${r.code} 移出群組 ${g.code}`);
    }
  }

  // 已寫入、但審核檔改為 reject／pending 或刪除的群組：成員移出（群組列保留，不硬刪除）
  const accepted = review.groups.filter((g) => g.decision === "accept").map((g) => g.code);
  const orphaned = await client.query<{
    id: string;
    code: string;
    group_code: string;
    group_id: string;
  }>(
    `select s.id, s.code, g.code as group_code, g.id as group_id
       from rail.stations s join rail.station_groups g on g.id = s.group_id
      where not (g.code = any($1))`,
    [accepted],
  );
  for (const r of orphaned.rows) {
    await client.query(`update rail.stations set group_id = null where id = $1`, [r.id]);
    await revision(
      "rail.stations",
      r.id,
      "update",
      { groupId: r.group_id, groupCode: r.group_code },
      { groupId: null },
    );
    stats.updated += 1;
    changes.push(`車站 ${r.code} 移出群組 ${r.group_code}（審核檔未接受）`);
  }
  return { stats, changes };
}
