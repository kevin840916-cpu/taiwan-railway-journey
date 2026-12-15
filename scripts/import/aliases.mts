// 人工審核的車站別名（舊站名等，驗收 3-2）：data/review/station-aliases.yaml。
//
//   npm run import -- aliases [--apply]   預設 dry-run；只新增檔案中有、資料庫沒有的別名
//
// 不改站名與車站代碼；每筆別名都要寫佐證。別名從檔案刪除時不會自動刪除資料庫的別名（主資料不硬刪除），
// 需要移除時另行處理並留下修訂紀錄。
import type pg from "pg";
import { parse as parseYaml } from "yaml";
import { z } from "zod";

export const ALIASES_REVIEW_FILE = "data/review/station-aliases.yaml";

export const aliasesReviewSchema = z.object({
  aliases: z
    .array(
      z.object({
        station: z.string().regex(/^[a-z0-9-]+$/),
        name: z.string().trim().min(1),
        type: z.enum(["former_name", "alternate", "romanization", "abbreviation"]),
        lang: z.string().default("zh-Hant"),
        confidence: z.enum(["A", "B", "C", "D"]),
        evidence: z.string().trim().min(1),
      }),
    )
    .default([]),
});

export type AliasesReview = z.infer<typeof aliasesReviewSchema>;

export function parseAliasesReview(text: string): AliasesReview {
  const review = aliasesReviewSchema.parse(parseYaml(text) ?? {});
  const keys = new Set<string>();
  for (const a of review.aliases) {
    const key = `${a.station}|${a.name}|${a.type}`;
    if (keys.has(key)) throw new Error(`別名重複：${a.station}「${a.name}」`);
    keys.add(key);
  }
  return review;
}

export async function applyAliases(
  client: pg.ClientBase,
  review: AliasesReview,
): Promise<{ inserted: number; unchanged: number; changes: string[] }> {
  let inserted = 0;
  let unchanged = 0;
  const changes: string[] = [];
  for (const a of review.aliases) {
    const st = await client.query<{ id: string; name_zh: string }>(
      `select id, name_zh from rail.stations where code = $1`,
      [a.station],
    );
    if (st.rows.length === 0) throw new Error(`別名的車站不存在：${a.station}`);
    const { id, name_zh } = st.rows[0];
    if (a.name === name_zh) throw new Error(`別名「${a.name}」與 ${a.station} 現行站名相同`);
    const exists = await client.query(
      `select 1 from rail.station_aliases where station_id = $1 and name = $2 and alias_type = $3`,
      [id, a.name, a.type],
    );
    if (exists.rows.length) {
      unchanged += 1;
      continue;
    }
    const ins = await client.query<{ id: string }>(
      `insert into rail.station_aliases (station_id, name, lang, alias_type, confidence, source_note)
       values ($1, $2, $3, $4, $5, $6) returning id`,
      [id, a.name, a.lang, a.type, a.confidence, a.evidence],
    );
    await client.query(
      `insert into ops.data_revisions
         (entity_table, entity_id, change_type, before, after, reason, source_ref, review_status, reviewed_at)
       values ('rail.station_aliases', $1, 'insert', null, $2, '人工審核的車站別名', $3, 'approved', now())`,
      [
        ins.rows[0].id,
        JSON.stringify({ station: a.station, name: a.name, type: a.type }),
        ALIASES_REVIEW_FILE,
      ],
    );
    inserted += 1;
    changes.push(
      `${a.station}（${name_zh}）新增${a.type === "former_name" ? "舊名" : "別名"}「${a.name}」`,
    );
  }
  return { inserted, unchanged, changes };
}
