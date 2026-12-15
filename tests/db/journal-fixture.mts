// ⚠️ 虛構測試資料：Phase 4 私人紀錄測試用的路網與使用者。站名、代碼、里程、日期全部是捏造的，
// 只在交易內建立並於測試結束 rollback，永遠不寫入種子或正式資料庫。
//
// 路網（系統 test-metro）：
//   m1 ─ m2 ─ m3 ─ m4        線 L1：m1→m2→m3→m4（另含分母測試用的 m6、m7、m8、mr）
//        │         │        線 L2（環狀）：m2→m3→m4→m5→m2
//        └── m5 ───┘        m2→m4 有兩條路徑（經 m3 或經 m5），用於 BR-11
// 路段長度：m1-m2 1000 官方、m2-m3 2000 線型估算、m3-m4 無長度、m4-m5 1500 官方、m5-m2 2500 官方。
// 其他車站：m6 暫停營運、m7 未通車、m8 現行站址位置不明、mr 遷移車站（舊址 2000-01-01～2010-06-30）、
//          mz 已裁撤（站址可造訪）、mx 已裁撤（站址不可合法造訪）。
// 系統 test-rail 的 r1、test-hsr 的 h1 與 m3 同名「虛構板橋」（BR-20）。
import { createHash, randomUUID } from "node:crypto";
import type pg from "pg";

export const USER_A = "00000000-0000-4000-8000-00000000000a";
export const USER_B = "00000000-0000-4000-8000-00000000000b";
export const USER_C = "00000000-0000-4000-8000-00000000000c";

export interface JournalFixture {
  ws: string;
  wsC: string;
  station: Record<string, string>;
  site: Record<string, string>;
  formerSite: Record<string, string>;
  system: Record<string, string>;
  line: Record<string, string>;
  segment: Record<string, string>;
}

export function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function segKey(a: string, b: string): string {
  return [a, b].sort().join("-");
}

export async function createJournalFixture(c: pg.ClientBase): Promise<JournalFixture> {
  const q = async <T extends pg.QueryResultRow>(sql: string, params: unknown[] = []) =>
    (await c.query<T>(sql, params)).rows;

  await q(`insert into rail.operators (code, name_zh) values ('TESTJ', '虛構測試業者')`);
  const system: Record<string, string> = {};
  for (const [code, name, type] of [
    ["test-metro", "虛構測試捷運", "metro"],
    ["test-rail", "虛構測試鐵路", "conventional"],
    ["test-hsr", "虛構測試高鐵", "high_speed"],
  ] as const) {
    const [row] = await q<{ id: string }>(
      `insert into rail.systems (code, operator_id, name_zh, system_type, stamp_style, sort_order)
       select $1, id, $2, $3, 'metro', 999 from rail.operators where code = 'TESTJ' returning id`,
      [code, name, type],
    );
    system[code] = row!.id;
  }

  const station: Record<string, string> = {};
  const site: Record<string, string> = {};
  const formerSite: Record<string, string> = {};
  const stations: Array<{
    key: string;
    system: string;
    name: string;
    status?: string;
    precision?: string;
    siteRole?: string;
    access?: string;
  }> = [
    { key: "m1", system: "test-metro", name: "虛構一站" },
    { key: "m2", system: "test-metro", name: "虛構二站" },
    { key: "m3", system: "test-metro", name: "虛構板橋" },
    { key: "m4", system: "test-metro", name: "虛構四站" },
    { key: "m5", system: "test-metro", name: "虛構五站" },
    { key: "m6", system: "test-metro", name: "虛構暫停站", status: "suspended" },
    {
      key: "m7",
      system: "test-metro",
      name: "虛構未通車站",
      status: "planned",
      siteRole: "planned",
    },
    { key: "m8", system: "test-metro", name: "虛構不明站", precision: "unknown" },
    { key: "mr", system: "test-metro", name: "虛構遷移站" },
    {
      key: "mz",
      system: "test-metro",
      name: "虛構廢站",
      status: "closed",
      siteRole: "former",
      access: "open",
    },
    {
      key: "mx",
      system: "test-metro",
      name: "虛構禁區廢站",
      status: "closed",
      siteRole: "former",
      access: "closed",
    },
    { key: "r1", system: "test-rail", name: "虛構板橋" },
    { key: "h1", system: "test-hsr", name: "虛構板橋" },
  ];
  let lon = 121.0;
  for (const s of stations) {
    lon += 0.01;
    const [st] = await q<{ id: string }>(
      `insert into rail.stations (code, system_id, name_zh, operational_status, confidence)
       values ($1, $2, $3, $4, 'D') returning id`,
      [`test-${s.key}`, system[s.system], s.name, s.status ?? "operating"],
    );
    station[s.key] = st!.id;
    const precision = s.precision ?? "exact";
    const [si] = await q<{ id: string }>(
      `insert into rail.station_sites (station_id, site_role, geom, location_precision, access_status,
                                       valid_from, valid_from_precision, confidence)
       values ($1, $2, case when $3 = 'unknown' then null
                            else extensions.st_setsrid(extensions.st_makepoint($4, 24.0), 4326)::extensions.geography end,
               $3, $5, $6::date, case when $6::date is null then null else 'day' end, 'D')
       returning id`,
      [
        station[s.key],
        s.siteRole ?? "current",
        precision,
        lon,
        s.access ?? "unknown",
        s.key === "mr" ? "2010-07-01" : null,
      ],
    );
    site[s.key] = si!.id;
  }

  // 遷移車站 mr 的舊址：2000-01-01～2010-06-30 是車站位置，之後保存為可造訪的遺構。
  const [former] = await q<{ id: string }>(
    `insert into rail.station_sites (station_id, site_role, geom, location_precision, access_status,
                                     preservation_status, valid_from, valid_from_precision,
                                     valid_to, valid_to_precision, confidence)
     values ($1, 'former', extensions.st_setsrid(extensions.st_makepoint(121.5, 24.1), 4326)::extensions.geography,
             'exact', 'open', 'ruins', '2000-01-01', 'day', '2010-06-30', 'day', 'D')
     returning id`,
    [station.mr],
  );
  formerSite.mr = former!.id;

  const segment: Record<string, string> = {};
  for (const [a, b, len, source] of [
    ["m1", "m2", 1000, "official"],
    ["m2", "m3", 2000, "geometry"],
    ["m3", "m4", null, "none"],
    ["m4", "m5", 1500, "official"],
    ["m5", "m2", 2500, "official"],
  ] as const) {
    const [row] = await q<{ id: string }>(
      `insert into rail.segments (system_id, station_a_id, station_b_id, length_m, length_source, confidence)
       values ($1, least($2::uuid, $3::uuid), greatest($2::uuid, $3::uuid), $4, $5, 'D') returning id`,
      [system["test-metro"], station[a], station[b], len, source],
    );
    segment[segKey(a, b)] = row!.id;
  }

  const line: Record<string, string> = {};
  const lines: Array<[string, string[], Array<[string, string]>]> = [
    [
      "L1",
      ["m1", "m2", "m3", "m4", "m6", "m7", "m8", "mr"],
      [
        ["m1", "m2"],
        ["m2", "m3"],
        ["m3", "m4"],
      ],
    ],
    [
      "L2",
      ["m2", "m3", "m4", "m5"],
      [
        ["m2", "m3"],
        ["m3", "m4"],
        ["m4", "m5"],
        ["m5", "m2"],
      ],
    ],
  ];
  for (const [code, sts, segs] of lines) {
    const [row] = await q<{ id: string }>(
      `insert into rail.lines (code, system_id, name_zh, line_kind)
       values ($1, $2, $3, 'main') returning id`,
      [`test-${code.toLowerCase()}`, system["test-metro"], `虛構 ${code} 線`],
    );
    line[code] = row!.id;
    for (const [i, s] of sts.entries()) {
      await q(`insert into rail.line_stations (line_id, seq, station_id) values ($1, $2, $3)`, [
        row!.id,
        i + 1,
        station[s],
      ]);
    }
    for (const [i, [a, b]] of segs.entries()) {
      await q(`insert into rail.line_segments (line_id, seq, segment_id) values ($1, $2, $3)`, [
        row!.id,
        i + 1,
        segment[segKey(a, b)],
      ]);
    }
  }

  // 使用者：A（owner）、B（受邀成員）在同一空間；C 在另一個空間。
  for (const [id, email] of [
    [USER_A, "a@example.test"],
    [USER_B, "b@example.test"],
    [USER_C, "c@example.test"],
  ]) {
    await q(`insert into auth.users (id, email) values ($1, $2)`, [id, email]);
  }
  const [{ ws }] = (await q<{ ws: string }>(
    `select journal.bootstrap_owner($1, '虛構 A', '虛構空間') as ws`,
    [USER_A],
  )) as [{ ws: string }];
  const [{ wsC }] = (await q<{ wsC: string }>(
    `select journal.bootstrap_owner($1, '虛構 C', '虛構另一空間') as "wsC"`,
    [USER_C],
  )) as [{ wsC: string }];
  const token = randomUUID();
  await q(
    `insert into journal.workspace_invitations (workspace_id, token_hash, invited_by, expires_at)
     values ($1, $2, $3, now() + interval '7 days')`,
    [ws, tokenHash(token), USER_A],
  );
  await q(`select journal.accept_invitation($1, $2, '虛構 B')`, [tokenHash(token), USER_B]);

  return { ws, wsC, station, site, formerSite, system, line, segment };
}

/**
 * 以指定使用者身分執行（模擬 Supabase：authenticated 角色＋JWT sub）；userId 為 null 時是未登入（anon）。
 * 在 savepoint 內執行，最後強制檢查延遲約束（交易最後會 rollback，否則延遲約束不會被檢查）。
 */
export async function asUser<T>(
  c: pg.ClientBase,
  userId: string | null,
  fn: () => Promise<T>,
): Promise<{ ok: true; value: T } | { ok: false; error: string }> {
  await c.query("savepoint as_user");
  try {
    await c.query(`set local role ${userId ? "authenticated" : "anon"}`);
    await c.query(`select set_config('request.jwt.claims', $1, true)`, [
      userId ? JSON.stringify({ sub: userId, role: "authenticated" }) : "",
    ]);
    const value = await fn();
    await c.query("set constraints all immediate");
    await c.query("set constraints all deferred");
    await c.query("release savepoint as_user");
    await c.query("reset role");
    return { ok: true, value };
  } catch (error) {
    await c.query("rollback to savepoint as_user");
    await c.query("reset role");
    return { ok: false, error: (error as Error).message };
  }
}

export async function mustAsUser<T>(
  c: pg.ClientBase,
  userId: string,
  fn: () => Promise<T>,
): Promise<T> {
  const res = await asUser(c, userId, fn);
  if (!res.ok) throw new Error(res.error);
  return res.value;
}

interface VisitInput {
  station: string;
  site?: string;
  on?: string | null;
  precision?: "day" | "month" | "year" | "unknown";
  participants: string[];
  arrivalMode?: string;
}

/** 以 participants[0]… 中的 actor 身分建立造訪（不檢查視角，由呼叫端以 asUser 包住）。 */
export async function insertVisit(
  c: pg.ClientBase,
  f: JournalFixture,
  v: VisitInput,
): Promise<string> {
  const precision = v.precision ?? (v.on === null ? "unknown" : "day");
  const on = v.on === undefined ? "2026-01-10" : v.on;
  const {
    rows: [row],
  } = await c.query<{ id: string }>(
    `insert into journal.station_visits (workspace_id, station_id, site_id, visited_on, date_precision, arrival_mode)
     values ($1, $2, $3, $4, $5, $6) returning id`,
    [f.ws, f.station[v.station], v.site ?? f.site[v.station], on, precision, v.arrivalMode ?? null],
  );
  for (const u of v.participants) {
    await c.query(
      `insert into journal.visit_participants (visit_id, workspace_id, user_id) values ($1, $2, $3)`,
      [row!.id, f.ws, u],
    );
  }
  return row!.id;
}

/** 依車站順序建立乘車與路段（同一系統 test-metro）。 */
export async function insertRide(
  c: pg.ClientBase,
  f: JournalFixture,
  path: string[],
  participants: string[],
  on = "2026-01-10",
): Promise<string> {
  const {
    rows: [row],
  } = await c.query<{ id: string }>(
    `insert into journal.train_rides (workspace_id, system_id, board_station_id, alight_station_id, ride_on, date_precision)
     values ($1, $2, $3, $4, $5, 'day') returning id`,
    [f.ws, f.system["test-metro"], f.station[path[0]!], f.station[path.at(-1)!], on],
  );
  for (let i = 0; i < path.length - 1; i++) {
    const from = path[i]!;
    const to = path[i + 1]!;
    const segId = f.segment[segKey(from, to)];
    if (!segId) throw new Error(`虛構路網沒有路段 ${from}-${to}`);
    await c.query(
      `insert into journal.ride_segments (ride_id, workspace_id, seq, segment_id, direction)
       select $1, $2, $3, $4, case when $5::uuid < $6::uuid then 'a_to_b' else 'b_to_a' end`,
      [row!.id, f.ws, i + 1, segId, f.station[from], f.station[to]],
    );
  }
  for (const u of participants) {
    await c.query(
      `insert into journal.ride_participants (ride_id, workspace_id, user_id) values ($1, $2, $3)`,
      [row!.id, f.ws, u],
    );
  }
  return row!.id;
}

export interface StatusRow {
  station_code: string;
  status: string;
  first_on: string | null;
  first_precision: string | null;
  last_on: string | null;
  visit_count: string;
}

export async function stationStatus(
  c: pg.ClientBase,
  f: JournalFixture,
  actor: string,
  users: string[],
  mode: "any" | "all",
): Promise<Map<string, StatusRow>> {
  const rows = await mustAsUser(c, actor, async () => {
    const res = await c.query<StatusRow>(
      `select station_code, status, to_char(first_on, 'YYYY-MM-DD') as first_on, first_precision,
              to_char(last_on, 'YYYY-MM-DD') as last_on, visit_count
         from journal.station_status($1, $2::uuid[], $3)`,
      [f.ws, users, mode],
    );
    return res.rows;
  });
  return new Map(rows.map((r) => [r.station_code.replace(/^test-/, ""), r]));
}
