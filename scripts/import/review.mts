// 同系統轉乘站合併（BR-22）：找出候選、讀取人工審核決定。
// 原則：**不自動合併**。同系統同名的外部車站一律列為候選；
// 使用者在審核檔寫下「合併」或「維持分開」後，才能正式寫入（--apply）。
import { readFile } from "node:fs/promises";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import type { NormalizedSnapshot } from "./model.mts";
import { distanceMeters } from "./util.mts";

export const reviewDecisionsSchema = z
  .object({
    system: z.string().regex(/^[a-z0-9-]+$/),
    /** 每組外部代碼視為同一座車站；第一個代碼為主要代碼（決定 code 與站名） */
    merge: z.array(z.array(z.string().min(1)).min(2)).default([]),
    /** 審核後確認為不同車站的組合 */
    keepSeparate: z.array(z.array(z.string().min(1)).min(2)).default([]),
  })
  .superRefine((d, ctx) => {
    const seen = new Set<string>();
    for (const group of d.merge) {
      for (const id of group) {
        if (seen.has(id)) {
          ctx.addIssue({ code: "custom", message: `外部代碼 ${id} 出現在多個合併組` });
        }
        seen.add(id);
      }
    }
  });
export type ReviewDecisions = z.infer<typeof reviewDecisionsSchema>;

export function emptyDecisions(system: string): ReviewDecisions {
  return { system, merge: [], keepSeparate: [] };
}

export async function loadDecisions(path: string, system: string): Promise<ReviewDecisions> {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return emptyDecisions(system);
    throw error;
  }
  const decisions = reviewDecisionsSchema.parse(parseYaml(text) ?? { system });
  if (decisions.system !== system) {
    throw new Error(`審核檔 ${path} 的 system 為 ${decisions.system}，與匯入系統 ${system} 不符`);
  }
  return decisions;
}

export type MergeCandidate = {
  nameZh: string;
  externalIds: string[];
  /** 兩兩之間最大距離（公尺）；缺座標時為 null */
  maxDistanceM: number | null;
  resolved: boolean;
};

const normalizeName = (name: string) => name.replace(/\s+/g, "").replace(/站$/, "");

/** 同名（去除空白與結尾「站」字）的外部車站組成候選組，並標示是否已有審核決定。 */
export function findMergeCandidates(
  snapshot: NormalizedSnapshot,
  decisions: ReviewDecisions,
): MergeCandidate[] {
  const byName = new Map<string, NormalizedSnapshot["stations"]>();
  for (const s of snapshot.stations) {
    const key = normalizeName(s.nameZh);
    byName.set(key, [...(byName.get(key) ?? []), s]);
  }

  const coveredTogether = (a: string, b: string) =>
    [...decisions.merge, ...decisions.keepSeparate].some((g) => g.includes(a) && g.includes(b));

  const candidates: MergeCandidate[] = [];
  for (const stations of byName.values()) {
    if (stations.length < 2) continue;
    const ids = stations.map((s) => s.externalId).sort();
    let maxDistanceM: number | null = 0;
    let resolved = true;
    for (let i = 0; i < stations.length; i++) {
      for (let j = i + 1; j < stations.length; j++) {
        const a = stations[i];
        const b = stations[j];
        if (!coveredTogether(a.externalId, b.externalId)) resolved = false;
        if (a.position && b.position && maxDistanceM !== null) {
          maxDistanceM = Math.max(maxDistanceM, Math.round(distanceMeters(a.position, b.position)));
        } else {
          maxDistanceM = null;
        }
      }
    }
    candidates.push({ nameZh: stations[0].nameZh, externalIds: ids, maxDistanceM, resolved });
  }
  return candidates.sort((x, y) => x.externalIds[0].localeCompare(y.externalIds[0]));
}

/** 依審核檔把外部代碼分組：回傳「外部代碼 → 主要外部代碼」。未列入合併者自成一組。 */
export function groupStations(
  snapshot: NormalizedSnapshot,
  decisions: ReviewDecisions,
): Map<string, string> {
  const known = new Set(snapshot.stations.map((s) => s.externalId));
  const primaryOf = new Map<string, string>();
  for (const group of decisions.merge) {
    const present = group.filter((id) => known.has(id));
    const missing = group.filter((id) => !known.has(id));
    if (missing.length > 0) {
      throw new Error(`審核檔合併組含快照中不存在的外部代碼：${missing.join("、")}`);
    }
    for (const id of present) primaryOf.set(id, present[0]);
  }
  for (const id of known) if (!primaryOf.has(id)) primaryOf.set(id, id);
  return primaryOf;
}
