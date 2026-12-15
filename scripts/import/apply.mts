// 冪等匯入：把正規化快照寫入 rail，並以 ops.source_records／ops.data_revisions 追蹤（docs/DATABASE.md §5.5）。
// 規則重點：
// - 同一份快照重跑：第二次「新增 0、變更 0」（驗收 2-3）。比對依據是來源紀錄的 payload_hash。
// - 改名：舊名寫入 station_aliases（former_name），code 不變，修訂待審（BR-40，驗收 2-7）。
// - 來源消失：不刪除主資料，標記 missing_since 並產生待審修訂（驗收 2-8）。
// - 座標大幅移動、移除座標：不自動套用，產生 relocate 待審修訂。
// - 低可信度來源不自動覆寫高可信度資料（DATA_SOURCES §4）。
// - 同系統轉乘站：依人工審核檔合併，不自動合併（BR-22，見 review.mts）。
// 本函式不開啟或提交交易；呼叫端（cli.mts、測試）負責 begin／commit／rollback。
import type pg from "pg";
import {
  isWithinTaiwan,
  normalizedSnapshotSchema,
  type Confidence,
  type NormalizedLine,
  type NormalizedSnapshot,
  type NormalizedSnapshotInput,
  type NormalizedStation,
} from "./model.mts";
import {
  emptyDecisions,
  findMergeCandidates,
  groupStations,
  type MergeCandidate,
  type ReviewDecisions,
} from "./review.mts";
import {
  distanceMeters,
  isLowerConfidence,
  lengthFromKmMarkers,
  segmentExternalId,
  sha256,
  slugify,
} from "./util.mts";

export const DEFAULT_RELOCATE_THRESHOLD_M = 200;

export type ChangeType = "insert" | "update" | "status_change" | "rename" | "relocate" | "merge";
export type ReviewStatus = "pending" | "auto_applied";

export type RevisionRecord = {
  entityTable: string;
  entityId: string | null;
  changeType: ChangeType;
  reviewStatus: ReviewStatus;
  reason: string;
  before: unknown;
  after: unknown;
  sourceRef: string;
};

export type ImportStats = {
  inserted: number;
  updated: number;
  unchanged: number;
  pending: number;
  missing: number;
};

export type ImportResult = {
  runId: string;
  sourceCode: string;
  systemCode: string;
  snapshotHash: string;
  stats: ImportStats;
  revisions: RevisionRecord[];
  candidates: MergeCandidate[];
  issues: string[];
};

export type ImportOptions = {
  decisions?: ReviewDecisions;
  /** 正式寫入時為 true：仍有未審核的轉乘合併候選就拒絕匯入 */
  requireResolvedCandidates?: boolean;
  relocateThresholdM?: number;
  triggeredBy?: string;
};

export class UnresolvedCandidatesError extends Error {
  readonly candidates: MergeCandidate[];

  constructor(candidates: MergeCandidate[]) {
    super(
      `有 ${candidates.length} 組同系統同名車站尚未審核（BR-22 不自動合併）：` +
        candidates.map((c) => `${c.nameZh}（${c.externalIds.join("、")}）`).join("；"),
    );
    this.candidates = candidates;
  }
}

type Ctx = {
  client: pg.ClientBase;
  runId: string;
  sourceId: string;
  sourceCode: string;
  sourceConfidence: Confidence;
  systemId: string;
  systemCode: string;
  relocateThresholdM: number;
  stats: ImportStats;
  revisions: RevisionRecord[];
  issues: string[];
};

type SourceRecordRow = {
  id: string;
  entity_id: string | null;
  payload: unknown;
  payload_hash: string;
  missing_since_run_id: string | null;
};

type EntityType = "station" | "station_site" | "line" | "segment";

/**
 * 依站序取相鄰兩站。環狀線（BR-14）的 main 型態另加「最後一站 → 第一站」，
 * 範圍檔不必把起點站重複寫在最後；若已重複寫出（首尾同站）則不再補。
 */
export function adjacentPairs<T extends { stationExternalId: string }>(
  ordered: T[],
  closeLoop: boolean,
): [T, T][] {
  const pairs: [T, T][] = [];
  for (let i = 0; i + 1 < ordered.length; i++) pairs.push([ordered[i], ordered[i + 1]]);
  const first = ordered[0];
  const last = ordered[ordered.length - 1];
  if (closeLoop && ordered.length > 2 && first.stationExternalId !== last.stationExternalId) {
    pairs.push([last, first]);
  }
  return pairs;
}

const loopLineIds = (snapshot: NormalizedSnapshot) =>
  new Set(snapshot.lines.filter((l) => l.isLoop).map((l) => l.externalId));

// ---------- 共用：來源紀錄與修訂 ----------
// 來源紀錄依「來源＋系統＋類型＋外部代碼」查找（D-51）：同一來源下不同系統可能共用代碼，
// 例如 osm 的台中綠線 g 與台北捷運松山新店線 g。

async function findRecord(ctx: Ctx, type: EntityType, externalId: string) {
  const { rows } = await ctx.client.query<SourceRecordRow>(
    `select id, entity_id, payload, payload_hash, missing_since_run_id
       from ops.source_records
      where source_id = $1 and system_id = $2 and entity_type = $3 and external_id = $4`,
    [ctx.sourceId, ctx.systemId, type, externalId],
  );
  return rows[0] ?? null;
}

async function insertRecord(
  ctx: Ctx,
  type: EntityType,
  externalId: string,
  entityId: string,
  payload: unknown,
) {
  await ctx.client.query(
    `insert into ops.source_records
       (source_id, system_id, entity_type, external_id, entity_id, payload, payload_hash,
        first_seen_run_id, last_seen_run_id)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $8)`,
    [
      ctx.sourceId,
      ctx.systemId,
      type,
      externalId,
      entityId,
      JSON.stringify(payload),
      sha256(payload),
      ctx.runId,
    ],
  );
}

async function touchRecord(ctx: Ctx, recordId: string, payload?: unknown) {
  if (payload === undefined) {
    await ctx.client.query(
      `update ops.source_records set last_seen_run_id = $2, missing_since_run_id = null where id = $1`,
      [recordId, ctx.runId],
    );
  } else {
    await ctx.client.query(
      `update ops.source_records
          set last_seen_run_id = $2, missing_since_run_id = null, payload = $3, payload_hash = $4
        where id = $1`,
      [recordId, ctx.runId, JSON.stringify(payload), sha256(payload)],
    );
  }
}

async function recordRevision(
  ctx: Ctx,
  rev: Omit<RevisionRecord, "sourceRef"> & { externalId: string },
) {
  const sourceRef = `${ctx.sourceCode}:${rev.externalId}`;
  await ctx.client.query(
    `insert into ops.data_revisions
       (run_id, entity_table, entity_id, change_type, before, after, reason, source_ref, review_status)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      ctx.runId,
      rev.entityTable,
      rev.entityId,
      rev.changeType,
      rev.before === null ? null : JSON.stringify(rev.before),
      rev.after === null ? null : JSON.stringify(rev.after),
      rev.reason,
      sourceRef,
      rev.reviewStatus,
    ],
  );
  ctx.revisions.push({
    entityTable: rev.entityTable,
    entityId: rev.entityId,
    changeType: rev.changeType,
    reviewStatus: rev.reviewStatus,
    reason: rev.reason,
    before: rev.before,
    after: rev.after,
    sourceRef,
  });
  if (rev.changeType === "insert") ctx.stats.inserted += 1;
  else ctx.stats.updated += 1;
  if (rev.reviewStatus === "pending") ctx.stats.pending += 1;
}

async function uniqueCode(ctx: Ctx, table: "stations" | "lines", base: string): Promise<string> {
  for (let n = 1; ; n++) {
    const code = n === 1 ? base : `${base}-${n}`;
    const sql =
      table === "stations"
        ? `select 1 from rail.stations where code = $1`
        : `select 1 from rail.lines where code = $1 and system_id = $2`;
    const params = table === "stations" ? [code] : [code, ctx.systemId];
    const { rowCount } = await ctx.client.query(sql, params);
    if (!rowCount) return code;
  }
}

// ---------- 車站 ----------

type StationPayload = NormalizedStation;
type SitePayload = { position: NormalizedStation["position"]; address: string | null };

const POINT_SQL = (lon: string, lat: string) =>
  `extensions.st_setsrid(extensions.st_makepoint(${lon}::float8, ${lat}::float8), 4326)::extensions.geography`;

function sanitizeStation(ctx: Ctx, s: NormalizedStation): NormalizedStation {
  if (s.position && !isWithinTaiwan(s.position)) {
    ctx.issues.push(
      `車站 ${s.externalId}（${s.nameZh}）座標超出臺灣範圍（${s.position.lon}, ${s.position.lat}），以「位置不明」處理`,
    );
    return { ...s, position: null };
  }
  return s;
}

async function insertStation(
  ctx: Ctx,
  primary: NormalizedStation,
): Promise<{ stationId: string; siteId: string }> {
  const code = await uniqueCode(
    ctx,
    "stations",
    `${ctx.systemCode}-${slugify(primary.externalId)}`,
  );
  const confidence = primary.confidence ?? ctx.sourceConfidence;
  const station = await ctx.client.query<{ id: string }>(
    `insert into rail.stations (code, system_id, name_zh, name_en, confidence, history_summary)
     values ($1, $2, $3, $4, $5, null) returning id`,
    [code, ctx.systemId, primary.nameZh, primary.nameEn, confidence],
  );
  const stationId = station.rows[0].id;
  const p = primary.position;
  const site = await ctx.client.query<{ id: string }>(
    `insert into rail.station_sites
       (station_id, site_role, geom, location_precision, address, confidence, notes)
     values ($1, 'current', case when $2::float8 is null then null else ${POINT_SQL("$2", "$3")} end, $4, $5, $6, $7)
     returning id`,
    [
      stationId,
      p?.lon ?? null,
      p?.lat ?? null,
      p ? "exact" : "unknown",
      primary.address,
      confidence,
      primary.sourceNote,
    ],
  );
  if (!p) ctx.issues.push(`車站 ${primary.externalId}（${primary.nameZh}）沒有座標`);
  return { stationId, siteId: site.rows[0].id };
}

async function syncSiteRecord(
  ctx: Ctx,
  externalId: string,
  siteId: string | null,
  payload: SitePayload,
) {
  if (!siteId) return;
  const rec = await findRecord(ctx, "station_site", externalId);
  if (!rec) await insertRecord(ctx, "station_site", externalId, siteId, payload);
  else await touchRecord(ctx, rec.id, payload);
}

type StationRow = {
  id: string;
  code: string;
  name_zh: string;
  name_en: string | null;
  confidence: Confidence;
  site_id: string | null;
};

async function loadStation(ctx: Ctx, stationId: string): Promise<StationRow> {
  const { rows } = await ctx.client.query<StationRow>(
    `select s.id, s.code, s.name_zh, s.name_en, s.confidence, ss.id as site_id
       from rail.stations s
       left join rail.station_sites ss on ss.station_id = s.id and ss.site_role = 'current'
      where s.id = $1`,
    [stationId],
  );
  if (!rows[0]) throw new Error(`來源紀錄指向不存在的車站 ${stationId}`);
  return rows[0];
}

async function applyStationChanges(
  ctx: Ctx,
  row: StationRow,
  oldP: StationPayload,
  next: StationPayload,
) {
  const ext = next.externalId;
  if (isLowerConfidence(next.confidence ?? ctx.sourceConfidence, row.confidence)) {
    await recordRevision(ctx, {
      externalId: ext,
      entityTable: "rail.stations",
      entityId: row.id,
      changeType: "update",
      reviewStatus: "pending",
      reason: "來源可信度低於既有資料，不自動覆寫",
      before: oldP,
      after: next,
    });
    return;
  }

  if (oldP.nameZh !== next.nameZh) {
    await ctx.client.query(
      `insert into rail.station_aliases (station_id, name, alias_type, confidence, source_note)
       values ($1, $2, 'former_name', $3, $4)`,
      [row.id, row.name_zh, row.confidence, `${ctx.sourceCode} 來源改名前名稱`],
    );
    await ctx.client.query(`update rail.stations set name_zh = $2 where id = $1`, [
      row.id,
      next.nameZh,
    ]);
    await recordRevision(ctx, {
      externalId: ext,
      entityTable: "rail.stations",
      entityId: row.id,
      changeType: "rename",
      reviewStatus: "pending",
      reason: "來源車站名稱改變；舊名已寫入歷史名稱，code 不變",
      before: { nameZh: row.name_zh },
      after: { nameZh: next.nameZh },
    });
  }

  const simple: Record<string, unknown> = {};
  const simpleBefore: Record<string, unknown> = {};
  if (oldP.nameEn !== next.nameEn) {
    await ctx.client.query(`update rail.stations set name_en = $2 where id = $1`, [
      row.id,
      next.nameEn,
    ]);
    simpleBefore.nameEn = oldP.nameEn;
    simple.nameEn = next.nameEn;
  }
  if (oldP.address !== next.address && row.site_id) {
    await ctx.client.query(`update rail.station_sites set address = $2 where id = $1`, [
      row.site_id,
      next.address,
    ]);
    simpleBefore.address = oldP.address;
    simple.address = next.address;
  }
  if (oldP.confidence !== next.confidence && next.confidence) {
    await ctx.client.query(`update rail.stations set confidence = $2 where id = $1`, [
      row.id,
      next.confidence,
    ]);
    simpleBefore.confidence = oldP.confidence;
    simple.confidence = next.confidence;
  }

  const a = oldP.position;
  const b = next.position;
  const moved = a && b ? distanceMeters(a, b) : null;
  if (stableEqual(a, b)) {
    // 座標未變
  } else if (!a && b && row.site_id) {
    await ctx.client.query(
      `update rail.station_sites set geom = ${POINT_SQL("$2", "$3")}, location_precision = 'exact' where id = $1`,
      [row.site_id, b.lon, b.lat],
    );
    simpleBefore.position = null;
    simple.position = b;
  } else if (moved !== null && moved <= ctx.relocateThresholdM && row.site_id && b) {
    await ctx.client.query(
      `update rail.station_sites set geom = ${POINT_SQL("$2", "$3")} where id = $1`,
      [row.site_id, b.lon, b.lat],
    );
    simpleBefore.position = a;
    simple.position = b;
  } else {
    await recordRevision(ctx, {
      externalId: ext,
      entityTable: "rail.station_sites",
      entityId: row.site_id,
      changeType: "relocate",
      reviewStatus: "pending",
      reason:
        b === null
          ? "來源不再提供座標；不自動清除既有座標"
          : `來源座標移動約 ${Math.round(moved ?? 0)} 公尺（門檻 ${ctx.relocateThresholdM} 公尺），待判斷為修正座標或遷站`,
      before: { position: a },
      after: { position: b },
    });
  }

  if (Object.keys(simple).length > 0) {
    await recordRevision(ctx, {
      externalId: ext,
      entityTable: "rail.stations",
      entityId: row.id,
      changeType: "update",
      reviewStatus: "auto_applied",
      reason: "來源欄位更新",
      before: simpleBefore,
      after: simple,
    });
  }
}

function stableEqual(a: unknown, b: unknown) {
  return sha256(a ?? null) === sha256(b ?? null);
}

async function upsertStations(
  ctx: Ctx,
  snapshot: NormalizedSnapshot,
  primaryOf: Map<string, string>,
) {
  const groups = new Map<string, NormalizedStation[]>();
  for (const raw of snapshot.stations) {
    const s = sanitizeStation(ctx, raw);
    const primary = primaryOf.get(s.externalId) ?? s.externalId;
    const list = groups.get(primary) ?? [];
    if (s.externalId === primary) list.unshift(s);
    else list.push(s);
    groups.set(primary, list);
  }

  const stationIdOf = new Map<string, string>(); // 外部代碼 → 車站 uuid

  for (const [primaryExt, members] of groups) {
    const primary = members[0];
    // 同一條連線不可並行查詢（pg 9 將移除），依序執行
    const records: Awaited<ReturnType<typeof findRecord>>[] = [];
    for (const m of members) records.push(await findRecord(ctx, "station", m.externalId));
    const entityIds = [...new Set(records.flatMap((r) => (r?.entity_id ? [r.entity_id] : [])))];

    let stationId: string;
    if (entityIds.length > 1) {
      // 已分別存在的車站不在匯入時合併：記錄待審，暫時各自維持原對應
      await recordRevision(ctx, {
        externalId: primaryExt,
        entityTable: "rail.stations",
        entityId: entityIds[0],
        changeType: "merge",
        reviewStatus: "pending",
        reason: "審核檔要求合併的外部代碼已對應到不同車站；既有車站合併需人工處理",
        before: { entityIds },
        after: { externalIds: members.map((m) => m.externalId) },
      });
      members.forEach((m, i) => {
        const id = records[i]?.entity_id;
        if (id) stationIdOf.set(m.externalId, id);
      });
      for (const [i, m] of members.entries()) {
        const rec = records[i];
        if (rec) await touchRecord(ctx, rec.id, m);
      }
      continue;
    }

    if (entityIds.length === 0) {
      const { stationId: newId, siteId } = await insertStation(ctx, primary);
      stationId = newId;
      await recordRevision(ctx, {
        externalId: primaryExt,
        entityTable: "rail.stations",
        entityId: stationId,
        changeType: "insert",
        reviewStatus: "auto_applied",
        reason:
          members.length > 1 ? `新增車站（依審核檔合併 ${members.length} 個外部代碼）` : "新增車站",
        before: null,
        after: primary,
      });
      for (const m of members) await insertRecord(ctx, "station", m.externalId, stationId, m);
      await syncSiteRecord(ctx, primaryExt, siteId, {
        position: primary.position,
        address: primary.address,
      });
    } else {
      stationId = entityIds[0];
      const row = await loadStation(ctx, stationId);
      for (const [i, m] of members.entries()) {
        const rec = records[i];
        if (!rec) {
          await insertRecord(ctx, "station", m.externalId, stationId, m);
          await recordRevision(ctx, {
            externalId: m.externalId,
            entityTable: "rail.stations",
            entityId: stationId,
            changeType: "merge",
            reviewStatus: "auto_applied",
            reason: "依審核檔將外部代碼對應到既有車站",
            before: null,
            after: { externalId: m.externalId, code: row.code },
          });
          continue;
        }
        const wasMissing = rec.missing_since_run_id !== null;
        if (rec.payload_hash === sha256(m)) {
          await touchRecord(ctx, rec.id);
          if (!wasMissing) ctx.stats.unchanged += 1;
        } else {
          if (m.externalId === primaryExt) {
            await applyStationChanges(ctx, row, rec.payload as StationPayload, m);
          }
          await touchRecord(ctx, rec.id, m);
        }
        if (wasMissing) {
          await recordRevision(ctx, {
            externalId: m.externalId,
            entityTable: "rail.stations",
            entityId: stationId,
            changeType: "status_change",
            reviewStatus: "pending",
            reason: "先前在來源中消失的外部代碼重新出現，請確認營運狀態",
            before: { missing: true },
            after: { missing: false },
          });
        }
      }
      await syncSiteRecord(ctx, primaryExt, row.site_id, {
        position: primary.position,
        address: primary.address,
      });
    }
    for (const m of members) stationIdOf.set(m.externalId, stationId);
  }
  return stationIdOf;
}

// ---------- 路線 ----------

async function upsertLines(ctx: Ctx, lines: NormalizedLine[]) {
  const lineIdOf = new Map<string, string>();
  for (const l of lines) {
    const rec = await findRecord(ctx, "line", l.externalId);
    if (!rec) {
      const code = await uniqueCode(ctx, "lines", slugify(l.externalId));
      const { rows } = await ctx.client.query<{ id: string }>(
        `insert into rail.lines (system_id, code, name_zh, name_en, color, line_kind, is_loop)
         values ($1, $2, $3, $4, $5, $6, $7) returning id`,
        [ctx.systemId, code, l.nameZh, l.nameEn, l.color, l.lineKind, l.isLoop],
      );
      lineIdOf.set(l.externalId, rows[0].id);
      await insertRecord(ctx, "line", l.externalId, rows[0].id, l);
      await recordRevision(ctx, {
        externalId: l.externalId,
        entityTable: "rail.lines",
        entityId: rows[0].id,
        changeType: "insert",
        reviewStatus: "auto_applied",
        reason: "新增路線",
        before: null,
        after: l,
      });
      continue;
    }
    const lineId = rec.entity_id!;
    lineIdOf.set(l.externalId, lineId);
    if (rec.payload_hash === sha256(l)) {
      await touchRecord(ctx, rec.id);
      ctx.stats.unchanged += 1;
      continue;
    }
    await ctx.client.query(
      `update rail.lines set name_zh = $2, name_en = $3, color = $4, line_kind = $5, is_loop = $6 where id = $1`,
      [lineId, l.nameZh, l.nameEn, l.color, l.lineKind, l.isLoop],
    );
    await touchRecord(ctx, rec.id, l);
    await recordRevision(ctx, {
      externalId: l.externalId,
      entityTable: "rail.lines",
      entityId: lineId,
      changeType: "update",
      reviewStatus: "auto_applied",
      reason: "來源路線資料更新",
      before: rec.payload,
      after: l,
    });
  }
  return lineIdOf;
}

// ---------- 站序與路段 ----------

type SegmentPlan = {
  externalId: string;
  aId: string;
  bId: string;
  lengthM: number | null;
  lengthSource: "official" | "none";
};

async function upsertSequencesAndSegments(
  ctx: Ctx,
  snapshot: NormalizedSnapshot,
  primaryOf: Map<string, string>,
  stationIdOf: Map<string, string>,
  lineIdOf: Map<string, string>,
) {
  const primary = (ext: string) => primaryOf.get(ext) ?? ext;
  const officialKm = new Map<string, number>();
  for (const d of snapshot.distances) {
    officialKm.set(
      segmentExternalId(primary(d.fromStationExternalId), primary(d.toStationExternalId)),
      d.km,
    );
  }

  const byLine = new Map<string, NormalizedSnapshot["lineStations"]>();
  for (const ls of snapshot.lineStations) {
    const key = `${ls.lineExternalId}\u0000${ls.variant}`;
    byLine.set(key, [...(byLine.get(key) ?? []), ls]);
  }

  const segments = new Map<string, SegmentPlan>();
  const lineSegmentPlans: { lineId: string; variant: string; segExts: string[] }[] = [];
  const codeOf = new Map<string, string>();
  const stationCode = async (id: string) => {
    if (!codeOf.has(id)) {
      const { rows } = await ctx.client.query<{ code: string }>(
        `select code from rail.stations where id = $1`,
        [id],
      );
      codeOf.set(id, rows[0].code);
    }
    return codeOf.get(id)!;
  };

  const loops = loopLineIds(snapshot);
  for (const [key, list] of byLine) {
    const [lineExt, variant] = key.split("\u0000");
    const lineId = lineIdOf.get(lineExt)!;
    const ordered = [...list].sort((a, b) => a.seq - b.seq);
    const desired = ordered.map((ls) => ({
      seq: ls.seq,
      stationId: stationIdOf.get(ls.stationExternalId)!,
      km: ls.kmMarker,
    }));

    const existing = await ctx.client.query<{
      seq: number;
      station_id: string;
      km_marker: string | null;
    }>(
      `select seq, station_id, km_marker from rail.line_stations
        where line_id = $1 and variant = $2 and valid_to is null order by seq`,
      [lineId, variant],
    );
    const fmt = (rows: { seq: number; stationId: string; km: number | null }[]) =>
      rows.map((r) => `${r.seq}:${r.stationId}:${r.km === null ? "" : r.km.toFixed(3)}`).join("|");
    const before = existing.rows.map((r) => ({
      seq: r.seq,
      stationId: r.station_id,
      km: r.km_marker === null ? null : Number(r.km_marker),
    }));

    if (fmt(before) !== fmt(desired)) {
      await ctx.client.query(`delete from rail.line_segments where line_id = $1 and variant = $2`, [
        lineId,
        variant,
      ]);
      await ctx.client.query(
        `delete from rail.line_stations where line_id = $1 and variant = $2 and valid_to is null`,
        [lineId, variant],
      );
      for (const d of desired) {
        await ctx.client.query(
          `insert into rail.line_stations (line_id, variant, seq, station_id, km_marker) values ($1, $2, $3, $4, $5)`,
          [lineId, variant, d.seq, d.stationId, d.km],
        );
      }
      // 同一條連線不可並行查詢（pg 9 將移除），依序執行
      const describe = async (rows: typeof desired) => {
        const out = [];
        for (const r of rows)
          out.push({ seq: r.seq, station: await stationCode(r.stationId), km: r.km });
        return out;
      };
      await recordRevision(ctx, {
        externalId: `${lineExt}/${variant}`,
        entityTable: "rail.line_stations",
        entityId: lineId,
        changeType: before.length === 0 ? "insert" : "update",
        reviewStatus: before.length === 0 ? "auto_applied" : "pending",
        reason: before.length === 0 ? "新增路線站序" : "來源站序改變（已套用，舊站序保存在本修訂）",
        before: before.length === 0 ? null : await describe(before),
        after: await describe(desired),
      });
    }

    // 相鄰兩站組成路段
    const segExts: string[] = [];
    for (const [from, to] of adjacentPairs(ordered, loops.has(lineExt) && variant === "main")) {
      const aExt = primary(from.stationExternalId);
      const bExt = primary(to.stationExternalId);
      const aId = stationIdOf.get(from.stationExternalId)!;
      const bId = stationIdOf.get(to.stationExternalId)!;
      if (aId === bId) {
        ctx.issues.push(`路線 ${lineExt} 站序 ${from.seq}→${to.seq} 為同一車站，略過路段`);
        continue;
      }
      const segExt = segmentExternalId(aExt, bExt);
      const km = officialKm.get(segExt);
      const lengthM =
        km !== undefined ? Math.round(km * 1000) : lengthFromKmMarkers(from.kmMarker, to.kmMarker);
      const plan: SegmentPlan = {
        externalId: segExt,
        aId: aId < bId ? aId : bId,
        bId: aId < bId ? bId : aId,
        lengthM,
        lengthSource: lengthM === null ? "none" : "official",
      };
      const prev = segments.get(segExt);
      if (!prev) segments.set(segExt, plan);
      else if (prev.lengthM === null && plan.lengthM !== null) segments.set(segExt, plan);
      else if (
        prev.lengthM !== null &&
        plan.lengthM !== null &&
        Math.abs(prev.lengthM - plan.lengthM) > 10
      ) {
        ctx.issues.push(
          `路段 ${segExt} 在不同路線的里程不一致（${prev.lengthM} 與 ${plan.lengthM} 公尺），採用前者`,
        );
      }
      segExts.push(segExt);
    }
    lineSegmentPlans.push({ lineId, variant, segExts });
  }

  const segmentIdOf = new Map<string, string>();
  for (const plan of segments.values()) {
    const payload = {
      a: plan.externalId.split("~")[0],
      b: plan.externalId.split("~")[1],
      lengthM: plan.lengthM,
    };
    const rec = await findRecord(ctx, "segment", plan.externalId);
    if (!rec) {
      const inserted = await ctx.client.query<{ id: string }>(
        `insert into rail.segments (system_id, station_a_id, station_b_id, length_m, length_source, confidence)
         values ($1, $2, $3, $4, $5, $6)
         on conflict (system_id, station_a_id, station_b_id, path_code) do nothing
         returning id`,
        [ctx.systemId, plan.aId, plan.bId, plan.lengthM, plan.lengthSource, ctx.sourceConfidence],
      );
      let segmentId = inserted.rows[0]?.id;
      if (!segmentId) {
        const found = await ctx.client.query<{ id: string }>(
          `select id from rail.segments where system_id = $1 and station_a_id = $2 and station_b_id = $3 and path_code = 'default'`,
          [ctx.systemId, plan.aId, plan.bId],
        );
        segmentId = found.rows[0].id;
      } else {
        await recordRevision(ctx, {
          externalId: plan.externalId,
          entityTable: "rail.segments",
          entityId: segmentId,
          changeType: "insert",
          reviewStatus: "auto_applied",
          reason: "新增路段",
          before: null,
          after: payload,
        });
      }
      await insertRecord(ctx, "segment", plan.externalId, segmentId, payload);
      segmentIdOf.set(plan.externalId, segmentId);
      continue;
    }
    const segmentId = rec.entity_id!;
    segmentIdOf.set(plan.externalId, segmentId);
    if (rec.payload_hash === sha256(payload)) {
      await touchRecord(ctx, rec.id);
      if (rec.missing_since_run_id === null) ctx.stats.unchanged += 1;
      continue;
    }
    await ctx.client.query(
      `update rail.segments set length_m = $2, length_source = $3 where id = $1`,
      [segmentId, plan.lengthM, plan.lengthSource],
    );
    await touchRecord(ctx, rec.id, payload);
    await recordRevision(ctx, {
      externalId: plan.externalId,
      entityTable: "rail.segments",
      entityId: segmentId,
      changeType: "update",
      reviewStatus: "auto_applied",
      reason: "來源站間距離更新",
      before: rec.payload,
      after: payload,
    });
  }

  for (const { lineId, variant, segExts } of lineSegmentPlans) {
    const desired = segExts.map((ext) => segmentIdOf.get(ext)!);
    const existing = await ctx.client.query<{ segment_id: string }>(
      `select segment_id from rail.line_segments where line_id = $1 and variant = $2 order by seq`,
      [lineId, variant],
    );
    if (existing.rows.map((r) => r.segment_id).join("|") === desired.join("|")) continue;
    await ctx.client.query(`delete from rail.line_segments where line_id = $1 and variant = $2`, [
      lineId,
      variant,
    ]);
    for (const [i, segmentId] of desired.entries()) {
      await ctx.client.query(
        `insert into rail.line_segments (line_id, variant, seq, segment_id) values ($1, $2, $3, $4)`,
        [lineId, variant, i + 1, segmentId],
      );
    }
  }
}

// ---------- 來源中消失 ----------

const ENTITY_SYSTEM_JOIN: Record<"station" | "line" | "segment", string> = {
  station: "rail.stations",
  line: "rail.lines",
  segment: "rail.segments",
};

async function markMissing(ctx: Ctx, type: "station" | "line" | "segment", present: Set<string>) {
  const { rows } = await ctx.client.query<{ id: string; external_id: string; entity_id: string }>(
    `select sr.id, sr.external_id, sr.entity_id
       from ops.source_records sr
       join ${ENTITY_SYSTEM_JOIN[type]} e on e.id = sr.entity_id
      where sr.source_id = $1 and sr.entity_type = $2 and sr.system_id = $3 and e.system_id = $3
        and sr.missing_since_run_id is null
      order by sr.external_id`,
    [ctx.sourceId, type, ctx.systemId],
  );
  for (const r of rows) {
    if (present.has(r.external_id)) continue;
    await ctx.client.query(
      `update ops.source_records set missing_since_run_id = $2 where id = $1`,
      [r.id, ctx.runId],
    );
    if (type === "station") {
      await ctx.client.query(
        `update ops.source_records set missing_since_run_id = $3
          where source_id = $1 and system_id = $4 and entity_type = 'station_site' and external_id = $2
            and missing_since_run_id is null`,
        [ctx.sourceId, r.external_id, ctx.runId, ctx.systemId],
      );
    }
    ctx.stats.missing += 1;
    await recordRevision(ctx, {
      externalId: r.external_id,
      entityTable: ENTITY_SYSTEM_JOIN[type],
      entityId: r.entity_id,
      changeType: "status_change",
      reviewStatus: "pending",
      reason: "來源中已找不到此外部代碼；主資料不刪除，待審是否裁撤或更名",
      before: { inSource: true },
      after: { inSource: false },
    });
  }
}

// ---------- 主流程 ----------

export async function runImport(
  client: pg.ClientBase,
  input: NormalizedSnapshotInput,
  options: ImportOptions = {},
): Promise<ImportResult> {
  const snapshot = normalizedSnapshotSchema.parse(input);
  const decisions = options.decisions ?? emptyDecisions(snapshot.systemCode);
  if (decisions.system !== snapshot.systemCode) {
    throw new Error(`審核檔系統 ${decisions.system} 與快照系統 ${snapshot.systemCode} 不符`);
  }
  const candidates = findMergeCandidates(snapshot, decisions);
  const unresolved = candidates.filter((c) => !c.resolved);
  if (options.requireResolvedCandidates && unresolved.length > 0) {
    throw new UnresolvedCandidatesError(unresolved);
  }
  const primaryOf = groupStations(snapshot, decisions);

  const source = await client.query<{ id: string; default_confidence: Confidence }>(
    `select id, default_confidence from ops.data_sources where code = $1`,
    [snapshot.sourceCode],
  );
  if (!source.rows[0])
    throw new Error(`資料來源不存在：${snapshot.sourceCode}（請先執行 npm run db:seed）`);
  const system = await client.query<{ id: string }>(`select id from rail.systems where code = $1`, [
    snapshot.systemCode,
  ]);
  if (!system.rows[0]) throw new Error(`鐵道系統不存在：${snapshot.systemCode}`);

  const { sourceMeta, ...content } = snapshot;
  const snapshotHash = sha256({ content, decisions });
  const run = await client.query<{ id: string }>(
    `insert into ops.import_runs (source_id, status, params, source_snapshot_hash, triggered_by)
     values ($1, 'running', $2, $3, $4) returning id`,
    [
      source.rows[0].id,
      JSON.stringify({ system: snapshot.systemCode, sourceMeta }),
      snapshotHash,
      options.triggeredBy ?? null,
    ],
  );

  const ctx: Ctx = {
    client,
    runId: run.rows[0].id,
    sourceId: source.rows[0].id,
    sourceCode: snapshot.sourceCode,
    sourceConfidence: source.rows[0].default_confidence,
    systemId: system.rows[0].id,
    systemCode: snapshot.systemCode,
    relocateThresholdM: options.relocateThresholdM ?? DEFAULT_RELOCATE_THRESHOLD_M,
    stats: { inserted: 0, updated: 0, unchanged: 0, pending: 0, missing: 0 },
    revisions: [],
    issues: [],
  };

  const stationIdOf = await upsertStations(ctx, snapshot, primaryOf);
  await markMissing(ctx, "station", new Set(snapshot.stations.map((s) => s.externalId)));

  const lineIdOf = await upsertLines(ctx, snapshot.lines);
  await markMissing(ctx, "line", new Set(snapshot.lines.map((l) => l.externalId)));

  await upsertSequencesAndSegments(ctx, snapshot, primaryOf, stationIdOf, lineIdOf);
  const presentSegments = new Set<string>();
  const primary = (ext: string) => primaryOf.get(ext) ?? ext;
  const byLine = new Map<string, NormalizedSnapshot["lineStations"]>();
  for (const ls of snapshot.lineStations) {
    const key = `${ls.lineExternalId}\u0000${ls.variant}`;
    byLine.set(key, [...(byLine.get(key) ?? []), ls]);
  }
  const loops = loopLineIds(snapshot);
  for (const [key, list] of byLine) {
    const [lineExt, variant] = key.split("\u0000");
    const ordered = [...list].sort((a, b) => a.seq - b.seq);
    for (const [a, b] of adjacentPairs(ordered, loops.has(lineExt) && variant === "main")) {
      presentSegments.add(
        segmentExternalId(primary(a.stationExternalId), primary(b.stationExternalId)),
      );
    }
  }
  await markMissing(ctx, "segment", presentSegments);

  for (const c of unresolved) {
    ctx.issues.push(
      `未審核的同名車站候選：${c.nameZh}（${c.externalIds.join("、")}），目前各自建立車站身分`,
    );
  }

  await client.query(
    `update ops.import_runs set status = 'succeeded', finished_at = now(), stats = $2 where id = $1`,
    [ctx.runId, JSON.stringify({ ...ctx.stats, issues: ctx.issues.length })],
  );

  return {
    runId: ctx.runId,
    sourceCode: snapshot.sourceCode,
    systemCode: snapshot.systemCode,
    snapshotHash,
    stats: ctx.stats,
    revisions: ctx.revisions,
    candidates,
    issues: ctx.issues,
  };
}
