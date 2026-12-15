// 路線線型組裝（D-60）：依站序把路段線型接成路線；沒有線型的路段以兩站直線示意，另外回傳以虛線顯示。

export type Position = [number, number];
export type SegmentShape = { a: string; b: string; coordinates: Position[] };

/** 以「起站|迄站」查路段線型；反方向自動反轉座標 */
export type SegmentShapeIndex = Map<string, Position[]>;

export function indexSegmentShapes(segments: readonly SegmentShape[]): SegmentShapeIndex {
  const index: SegmentShapeIndex = new Map();
  for (const s of segments) {
    index.set(`${s.a}|${s.b}`, s.coordinates);
    index.set(`${s.b}|${s.a}`, [...s.coordinates].reverse());
  }
  return index;
}

export type AssembledLine = {
  /** 依實際軌道走向的連續線段（相鄰路段在車站相接後合併） */
  traced: Position[][];
  /** 沒有線型、以兩站直線示意的路段 */
  approximate: Position[][];
};

/**
 * 依站序組裝路線線型。
 * @param stations 站序（已排除沒有座標的車站；環狀線由呼叫端在尾端補回第一站）
 * @param positionOf 車站座標
 */
export function assembleLine(
  stations: readonly string[],
  positionOf: (code: string) => Position | undefined,
  index: SegmentShapeIndex,
): AssembledLine {
  const traced: Position[][] = [];
  const approximate: Position[][] = [];
  let run: Position[] | null = null;
  for (let i = 0; i + 1 < stations.length; i++) {
    const shape = index.get(`${stations[i]}|${stations[i + 1]}`);
    if (shape) {
      if (run) run.push(...shape.slice(1));
      else {
        run = [...shape];
        traced.push(run);
      }
      continue;
    }
    run = null;
    const a = positionOf(stations[i]);
    const b = positionOf(stations[i + 1]);
    if (a && b) approximate.push([a, b]);
  }
  return { traced, approximate };
}
