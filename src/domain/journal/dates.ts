// 不確定日期（BR-61）：使用者可以只記得年或年月，資料庫以該期間第一天儲存並保留精度。
// 「今天」一律以 Asia/Taipei 計算，不依瀏覽器或伺服器時區。

export const DATE_PRECISIONS = ["day", "month", "year", "unknown"] as const;
export type DatePrecision = (typeof DATE_PRECISIONS)[number];

export type FuzzyDate = { precision: DatePrecision; value: string | null };

const PATTERNS: Record<Exclude<DatePrecision, "unknown">, RegExp> = {
  day: /^(\d{4})-(\d{2})-(\d{2})$/,
  month: /^(\d{4})-(\d{2})$/,
  year: /^(\d{4})$/,
};

/** 台北時間的今天（YYYY-MM-DD）；offsetDays 用於「昨天」。 */
export function taipeiToday(now: Date = new Date(), offsetDays = 0): string {
  const shifted = new Date(now.getTime() + offsetDays * 86_400_000);
  // en-CA 的日期格式為 YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(shifted);
}

function validDay(y: number, m: number, d: number): boolean {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/**
 * 表單輸入 → 資料庫欄位。不合法時回傳 null（呼叫端顯示錯誤）。
 * 未來日期不允許（造訪與乘車都是已發生的事）；1900 年以前視為輸入錯誤。
 */
export function toStoredDate(
  input: FuzzyDate,
  today: string = taipeiToday(),
): { date: string | null; precision: DatePrecision } | null {
  if (input.precision === "unknown") return { date: null, precision: "unknown" };
  const m = PATTERNS[input.precision].exec(input.value ?? "");
  if (!m) return null;
  const y = Number(m[1]);
  const mo = input.precision === "year" ? 1 : Number(m[2]);
  const d = input.precision === "day" ? Number(m[3]) : 1;
  if (y < 1900 || mo < 1 || mo > 12 || !validDay(y, mo, d)) return null;
  const date = `${m[1]}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  // 只記得年或月時，以該期間第一天和今天比較（今年、本月都允許）
  if (date > today) return null;
  return { date, precision: input.precision };
}

/** 資料庫欄位 → 表單輸入值 */
export function fromStoredDate(date: string | null, precision: DatePrecision): FuzzyDate {
  if (precision === "unknown" || !date) return { precision: "unknown", value: null };
  const ymd = date.slice(0, 10);
  if (precision === "year") return { precision, value: ymd.slice(0, 4) };
  if (precision === "month") return { precision, value: ymd.slice(0, 7) };
  return { precision, value: ymd };
}

/** 顯示用：2015 年／2015 年 3 月／2015 年 3 月 5 日／日期不詳 */
export function formatFuzzyDate(date: string | null, precision: DatePrecision | string): string {
  if (precision === "unknown" || !date) return "日期不詳";
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  if (precision === "year") return `${y} 年`;
  if (precision === "month") return `${y} 年 ${m} 月`;
  return `${y} 年 ${m} 月 ${d} 日`;
}

export function parsePrecision(value: unknown): DatePrecision | null {
  return typeof value === "string" && (DATE_PRECISIONS as readonly string[]).includes(value)
    ? (value as DatePrecision)
    : null;
}
