// 完成率顯示（UI_SPEC §4、BR-12、BR-13b）。數字全部來自資料庫函式，這裡只負責排版；
// 分母為 0 時不顯示百分比，避免出現沒有意義的 0%。
import type { Completion } from "@/data/journal/records";
import { cn } from "@/lib/utils";

const pct = (n: number, d: number) => (d > 0 ? Math.floor((n / d) * 1000) / 10 : null);
const km = (m: number) => (m / 1000).toLocaleString("zh-TW", { maximumFractionDigits: 1 });

function Meter({ value, label }: { value: number | null; label: string }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="flex items-baseline justify-between gap-2">
        <span>{label}</span>
        {value !== null && <span className="font-mono text-xs">{value}%</span>}
      </p>
      <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary" style={{ width: `${value ?? 0}%` }} />
      </div>
    </div>
  );
}

export function CompletionSummary({ c, className }: { c: Completion; className?: string }) {
  // BR-13b：分母有缺長度的路段時，完乘率改用路段數；有估算長度時標示「約」
  const byCount = c.missingLengthCount > 0;
  const approx = c.estimatedLengthCount > 0 ? "約 " : "";
  const ride = byCount
    ? {
        value: pct(c.segmentsRidden, c.segmentsTotal),
        text: `路段完乘 ${c.segmentsRidden} / ${c.segmentsTotal} 段`,
      }
    : {
        value: pct(c.lengthRiddenM, c.lengthTotalM),
        text: `路段完乘 ${c.lengthRiddenM > 0 ? approx : ""}${km(c.lengthRiddenM)} / ${approx}${km(c.lengthTotalM)} km`,
      };
  return (
    <div className={cn("flex flex-col gap-2 text-sm", className)}>
      {c.stationsTotal > 0 && (
        <Meter
          value={pct(c.stationsUnlocked, c.stationsTotal)}
          label={`車站解鎖 ${c.stationsUnlocked} / ${c.stationsTotal} 站`}
        />
      )}
      {c.segmentsTotal > 0 && <Meter value={ride.value} label={ride.text} />}
      {byCount && (
        <p className="text-xs text-muted-foreground">
          有 {c.missingLengthCount} 段沒有里程資料，完乘率改以路段數計算。
        </p>
      )}
    </div>
  );
}

/** 視角說明：預設視角與「另一半加入前只算你的」提示 */
export function ViewNote({ label, fallback }: { label: string; fallback: boolean }) {
  return (
    <p className="text-sm text-muted-foreground">
      進度以「{label}」視角計算
      {fallback ? "（另一半加入前只顯示你的足跡）" : ""}，可在個人設定更改預設視角。
    </p>
  );
}
