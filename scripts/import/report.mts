// 匯入差異報告與資料品質報告（Markdown）。所有數字都來自匯入結果或資料庫查詢（驗收 2-10），不手寫。
import type pg from "pg";
import type { ImportResult } from "./apply.mts";

const CHANGE_LABEL: Record<string, string> = {
  insert: "新增",
  update: "更新",
  status_change: "狀態變更",
  rename: "改名",
  relocate: "位置變動",
  merge: "合併",
};
const REVIEW_LABEL: Record<string, string> = { pending: "待審", auto_applied: "已自動套用" };

const cell = (v: unknown) =>
  (v === null || v === undefined ? "—" : typeof v === "string" ? v : JSON.stringify(v))
    .replace(/\|/g, "\\|")
    .replace(/\n/g, " ")
    .slice(0, 160);

export function renderImportReport(result: ImportResult, mode: "dry-run" | "apply"): string {
  const s = result.stats;
  const lines: string[] = [
    `# 匯入${mode === "dry-run" ? "預覽（dry-run，未寫入）" : "結果（已寫入）"}：${result.systemCode}`,
    "",
    `- 資料來源：\`${result.sourceCode}\``,
    `- 匯入批次：\`${result.runId}\`${mode === "dry-run" ? "（已回復，不存在於資料庫）" : ""}`,
    `- 快照雜湊：\`${result.snapshotHash.slice(0, 16)}…\``,
    "",
    "| 新增 | 變更 | 未變 | 待審 | 來源消失 |",
    "|---:|---:|---:|---:|---:|",
    `| ${s.inserted} | ${s.updated} | ${s.unchanged} | ${s.pending} | ${s.missing} |`,
    "",
  ];

  const unresolved = result.candidates.filter((c) => !c.resolved);
  lines.push(`## 同系統同名車站（BR-22 轉乘合併候選）`, "");
  if (result.candidates.length === 0) {
    lines.push("無。", "");
  } else {
    lines.push(
      `共 ${result.candidates.length} 組，其中 **${unresolved.length} 組尚未審核**。`,
      "請在審核檔（`data/review/<system>.yaml`）的 `merge` 或 `keepSeparate` 寫下決定後再正式匯入。",
      "",
      "| 站名 | 外部代碼 | 最大距離（公尺） | 狀態 |",
      "|---|---|---:|---|",
      ...result.candidates.map(
        (c) =>
          `| ${cell(c.nameZh)} | ${cell(c.externalIds.join("、"))} | ${c.maxDistanceM ?? "缺座標"} | ${c.resolved ? "已審核" : "**待審核**"} |`,
      ),
      "",
    );
  }

  lines.push(`## 修訂紀錄（${result.revisions.length} 筆）`, "");
  if (result.revisions.length === 0) {
    lines.push("無變更。", "");
  } else {
    lines.push(
      "| 類型 | 審核 | 對象 | 來源 | 說明 | 變更前 | 變更後 |",
      "|---|---|---|---|---|---|---|",
    );
    for (const r of result.revisions) {
      lines.push(
        `| ${CHANGE_LABEL[r.changeType] ?? r.changeType} | ${REVIEW_LABEL[r.reviewStatus] ?? r.reviewStatus} | ${cell(r.entityTable)} | ${cell(r.sourceRef)} | ${cell(r.reason)} | ${cell(r.before)} | ${cell(r.after)} |`,
      );
    }
    lines.push("");
  }

  lines.push(`## 資料問題（${result.issues.length} 項）`, "");
  lines.push(...(result.issues.length ? result.issues.map((i) => `- ${i}`) : ["無。"]), "");
  return lines.join("\n");
}

export type SystemQuality = {
  systemCode: string;
  systemName: string;
  stations: number;
  stationsWithoutCoordinates: number;
  stationsWithoutCurrentSite: number;
  lowConfidenceStations: number;
  lines: number;
  segments: number;
  segmentsWithoutLength: number;
  missingFromSource: number;
};

export async function collectQuality(client: pg.ClientBase): Promise<{
  systems: SystemQuality[];
  pendingRevisions: number;
}> {
  const { rows } = await client.query<{
    code: string;
    name_zh: string;
    stations: string;
    no_coord: string;
    no_site: string;
    low_conf: string;
    lines: string;
    segments: string;
    no_length: string;
    missing: string;
  }>(`
    select sy.code, sy.name_zh,
      (select count(*) from rail.stations s where s.system_id = sy.id) as stations,
      (select count(*) from rail.stations s
         join rail.station_sites ss on ss.station_id = s.id and ss.site_role = 'current'
        where s.system_id = sy.id and ss.geom is null) as no_coord,
      (select count(*) from rail.stations s
        where s.system_id = sy.id
          and not exists (select 1 from rail.station_sites ss where ss.station_id = s.id and ss.site_role = 'current')) as no_site,
      (select count(*) from rail.stations s where s.system_id = sy.id and s.confidence = 'D') as low_conf,
      (select count(*) from rail.lines l where l.system_id = sy.id) as lines,
      (select count(*) from rail.segments g where g.system_id = sy.id and not g.is_superseded) as segments,
      (select count(*) from rail.segments g
        where g.system_id = sy.id and not g.is_superseded and g.length_source = 'none') as no_length,
      (select count(*) from ops.source_records sr
         join rail.stations s on s.id = sr.entity_id
        where sr.entity_type = 'station' and s.system_id = sy.id and sr.missing_since_run_id is not null) as missing
    from rail.systems sy
    order by sy.sort_order, sy.code`);
  const pending = await client.query<{ n: string }>(
    `select count(*) as n from ops.data_revisions where review_status = 'pending'`,
  );
  return {
    systems: rows.map((r) => ({
      systemCode: r.code,
      systemName: r.name_zh,
      stations: Number(r.stations),
      stationsWithoutCoordinates: Number(r.no_coord),
      stationsWithoutCurrentSite: Number(r.no_site),
      lowConfidenceStations: Number(r.low_conf),
      lines: Number(r.lines),
      segments: Number(r.segments),
      segmentsWithoutLength: Number(r.no_length),
      missingFromSource: Number(r.missing),
    })),
    pendingRevisions: Number(pending.rows[0].n),
  };
}

export function renderQualityReport(
  q: Awaited<ReturnType<typeof collectQuality>>,
  generatedAt: string,
): string {
  const lines = [
    "# 鐵道主資料品質報告",
    "",
    `產生時間：${generatedAt}（Asia/Taipei）。數字全部由資料庫查詢得出。`,
    "",
    "| 系統 | 車站 | 缺座標 | 缺現行站址 | 未證實（D） | 路線 | 路段 | 缺里程 | 來源消失 |",
    "|---|---:|---:|---:|---:|---:|---:|---:|---:|",
    ...q.systems.map(
      (s) =>
        `| ${s.systemName}（\`${s.systemCode}\`） | ${s.stations} | ${s.stationsWithoutCoordinates} | ${s.stationsWithoutCurrentSite} | ${s.lowConfidenceStations} | ${s.lines} | ${s.segments} | ${s.segmentsWithoutLength} | ${s.missingFromSource} |`,
    ),
    "",
    `待審修訂：${q.pendingRevisions} 筆。`,
    "",
    "> 車站數為已匯入的車站身分數，**不是**正式分母；分母規則見 docs/BUSINESS_RULES.md BR-34、BR-35。",
    "",
  ];
  return lines.join("\n");
}
