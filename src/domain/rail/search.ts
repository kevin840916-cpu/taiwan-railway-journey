// 車站搜尋（UI_SPEC §1）：站名、英文名、別名（舊站名）。純函式，在瀏覽器端執行（D-56）。

export type SearchableStation = {
  code: string;
  nameZh: string;
  nameEn: string | null;
  aliases?: { name: string; type: string }[];
};

export type SearchHit<T extends SearchableStation> = {
  station: T;
  /** 命中別名時的別名（畫面顯示「舊名：○○」） */
  matchedAlias: { name: string; type: string } | null;
  score: number;
};

/** 比對用字串：臺／台視為相同、全形轉半形、忽略大小寫與空白、去掉結尾「站」。 */
export function normalizeQuery(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/臺/g, "台")
    .toLowerCase()
    .replace(/[\s\-_'’.]/g, "")
    .replace(/(火車站|車站|站)$/u, "");
}

function scoreName(name: string, q: string): number {
  const n = normalizeQuery(name);
  if (!n) return 0;
  if (n === q) return 100;
  if (n.startsWith(q)) return 80;
  if (n.includes(q)) return 60;
  return 0;
}

/**
 * 依相符程度排序：完全相同 > 開頭相同 > 包含；站名優先於英文名與別名。
 * 同分時保留輸入順序（呼叫端已依系統排序）。
 */
export function searchStations<T extends SearchableStation>(
  stations: readonly T[],
  query: string,
  limit = 20,
): SearchHit<T>[] {
  const q = normalizeQuery(query);
  if (!q) return [];
  const hits: SearchHit<T>[] = [];
  stations.forEach((station) => {
    const byName = scoreName(station.nameZh, q);
    const byEn = station.nameEn ? scoreName(station.nameEn, q) - 5 : 0;
    let byAlias = 0;
    let matchedAlias: SearchHit<T>["matchedAlias"] = null;
    for (const a of station.aliases ?? []) {
      const s = scoreName(a.name, q) - 10;
      if (s > byAlias) {
        byAlias = s;
        matchedAlias = a;
      }
    }
    const score = Math.max(byName, byEn, byAlias);
    if (score <= 0) return;
    // 站名或英文名已命中時不必標示舊名
    hits.push({
      station,
      matchedAlias: byAlias > Math.max(byName, byEn) ? matchedAlias : null,
      score,
    });
  });
  return hits
    .map((h, i) => ({ h, i }))
    .sort((a, b) => b.h.score - a.h.score || a.i - b.i)
    .slice(0, limit)
    .map(({ h }) => h);
}

export const ALIAS_TYPE_LABELS: Record<string, string> = {
  former_name: "舊名",
  alternate: "別名",
  romanization: "拼音",
  abbreviation: "簡稱",
};
