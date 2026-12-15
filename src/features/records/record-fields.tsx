"use client";
// 紀錄表單共用欄位：日期（含只記得年／月，BR-61）與參與者（BR-50）。
import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { taipeiToday, type DatePrecision, type FuzzyDate } from "@/domain/journal/dates";
import { cn } from "@/lib/utils";

type DateMode = "today" | "yesterday" | "day" | "month" | "year" | "unknown";

const DATE_MODES: { mode: DateMode; label: string }[] = [
  { mode: "today", label: "今天" },
  { mode: "yesterday", label: "昨天" },
  { mode: "day", label: "選擇日期" },
  { mode: "month", label: "只記得年月" },
  { mode: "year", label: "只記得年份" },
  { mode: "unknown", label: "日期不詳" },
];

function modeOf(value: FuzzyDate): DateMode {
  if (value.precision !== "day") return value.precision;
  if (value.value === taipeiToday()) return "today";
  if (value.value === taipeiToday(new Date(), -1)) return "yesterday";
  return "day";
}

export function todayValue(): FuzzyDate {
  return { precision: "day", value: taipeiToday() };
}

/** 一排可點選的膠囊（role=radio），每個至少 44px 高 */
function ChipGroup<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            "min-h-11 rounded-full border px-3 text-sm transition-colors focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none",
            o.value === value
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border bg-card hover:bg-muted",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function DateField({
  value,
  onChange,
  legend = "日期",
}: {
  value: FuzzyDate;
  onChange: (v: FuzzyDate) => void;
  legend?: string;
}) {
  const id = useId();
  const mode = modeOf(value);
  const today = taipeiToday();
  const setMode = (m: DateMode) => {
    const current = value.value ?? today;
    const next: Record<DateMode, FuzzyDate> = {
      today: { precision: "day", value: today },
      yesterday: { precision: "day", value: taipeiToday(new Date(), -1) },
      day: { precision: "day", value: current.length === 10 ? current : today },
      month: { precision: "month", value: current.slice(0, 7) },
      year: { precision: "year", value: current.slice(0, 4) },
      unknown: { precision: "unknown", value: null },
    };
    onChange(next[m]);
  };
  const precisionInput: Partial<Record<DatePrecision, React.ReactNode>> = {
    day: (
      <Input
        id={id}
        type="date"
        max={today}
        className="h-11 w-auto"
        value={value.value ?? ""}
        onChange={(e) => onChange({ precision: "day", value: e.target.value })}
      />
    ),
    month: (
      <Input
        id={id}
        type="month"
        max={today.slice(0, 7)}
        className="h-11 w-auto"
        value={value.value ?? ""}
        onChange={(e) => onChange({ precision: "month", value: e.target.value })}
      />
    ),
    year: (
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        min={1900}
        max={Number(today.slice(0, 4))}
        className="h-11 w-28"
        value={value.value ?? ""}
        onChange={(e) => onChange({ precision: "year", value: e.target.value })}
      />
    ),
  };

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{legend}</legend>
      <ChipGroup
        label={legend}
        options={DATE_MODES.map((d) => ({ value: d.mode, label: d.label }))}
        value={mode}
        onChange={setMode}
      />
      {(mode === "day" || mode === "month" || mode === "year") && (
        <div className="flex items-center gap-2">
          <Label htmlFor={id} className="text-sm text-muted-foreground">
            {mode === "day" ? "日期" : mode === "month" ? "年月" : "年份（西元）"}
          </Label>
          {precisionInput[value.precision]}
        </div>
      )}
    </fieldset>
  );
}

export type MemberOption = { userId: string; displayName: string };

export function ParticipantsField({
  members,
  me,
  value,
  onChange,
}: {
  members: MemberOption[];
  me: string;
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const ordered = [...members].sort((a, b) => Number(b.userId === me) - Number(a.userId === me));
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">實際參與者</legend>
      <div className="flex flex-wrap gap-2">
        {ordered.map((m) => {
          const checked = value.includes(m.userId);
          return (
            <label
              key={m.userId}
              className={cn(
                "flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-3 text-sm has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring",
                checked ? "border-primary bg-primary/10" : "border-border bg-card",
              )}
            >
              <input
                type="checkbox"
                className="size-4 accent-[var(--brand-forest)]"
                checked={checked}
                onChange={(e) =>
                  onChange(
                    e.target.checked ? [...value, m.userId] : value.filter((id) => id !== m.userId),
                  )
                }
              />
              {m.displayName}
              {m.userId === me && "（我）"}
            </label>
          );
        })}
      </div>
      {value.length === 0 && (
        <p role="alert" className="text-sm text-destructive">
          至少要選一位參與者。
        </p>
      )}
    </fieldset>
  );
}

// ===== 記住上一次選擇的參與者（UI_SPEC §2：預設為上一次的選擇，初始為全部成員） =====
const lastKey = (me: string) => `trj:last-participants:${me}`;

export function defaultParticipants(me: string, members: MemberOption[]): string[] {
  const all = members.map((m) => m.userId);
  try {
    const saved = JSON.parse(window.localStorage.getItem(lastKey(me)) ?? "null") as unknown;
    if (Array.isArray(saved)) {
      const valid = saved.filter((id): id is string => typeof id === "string" && all.includes(id));
      if (valid.length) return valid;
    }
  } catch {
    // 無法讀取本機儲存（隱私模式等）時用預設值
  }
  return all;
}

export function rememberParticipants(me: string, ids: string[]) {
  try {
    window.localStorage.setItem(lastKey(me), JSON.stringify(ids));
  } catch {
    // 忽略：只是預設值的便利功能
  }
}
