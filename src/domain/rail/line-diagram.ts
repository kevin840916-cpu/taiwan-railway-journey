// 路線站序圖（UI_SPEC §3、BR-14）：把路線各 variant 整理成畫面用的資料。純函式。

export type DiagramInput = {
  isLoop: boolean;
  variants: { id: string; stations: string[] }[];
};

export type DiagramBranch = {
  variant: string;
  /** 分岔開始的車站（主線上的分歧站），主線為 null */
  forkFrom: string | null;
  /** 只列出這個分岔獨有的車站（共用段已在主線中） */
  stations: string[];
};

export type LineDiagram = {
  main: string[];
  /** 環狀線：主線最後一站接回第一站 */
  loopsBackTo: string | null;
  branches: DiagramBranch[];
  /** 所有 variant 合併後的不重複車站數（同一路線的共用站只算一次，BR-22） */
  uniqueStationCount: number;
};

export function buildLineDiagram(line: DiagramInput): LineDiagram {
  const mainVariant = line.variants.find((v) => v.id === "main") ?? line.variants[0];
  const main = mainVariant ? [...mainVariant.stations] : [];
  const onMain = new Set(main);
  const branches: DiagramBranch[] = [];
  for (const v of line.variants) {
    if (v === mainVariant) continue;
    // 從 variant 頭尾找出與主線共用的部分，剩下的是分岔獨有段
    const own = v.stations.filter((s) => !onMain.has(s));
    if (own.length === 0) continue;
    const firstOwn = v.stations.indexOf(own[0]);
    const lastOwn = v.stations.indexOf(own[own.length - 1]);
    const before = firstOwn > 0 ? v.stations[firstOwn - 1] : null;
    const after = lastOwn < v.stations.length - 1 ? v.stations[lastOwn + 1] : null;
    const forkFrom =
      before && onMain.has(before) ? before : after && onMain.has(after) ? after : null;
    // 分岔在末端時（例如往蘆洲），由分歧站往外列；分岔在起點時（分歧站在後面），反轉成由分歧站往外
    const ordered = forkFrom === after && forkFrom !== before ? [...own].reverse() : own;
    branches.push({ variant: v.id, forkFrom, stations: ordered });
  }
  const all = new Set(line.variants.flatMap((v) => v.stations));
  return {
    main,
    loopsBackTo:
      line.isLoop && main.length > 2 && main[0] !== main[main.length - 1] ? main[0] : null,
    branches,
    uniqueStationCount: all.size,
  };
}
