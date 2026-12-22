"use client";
// 新增區間乘車（UI_SPEC §2、BR-08～13、D-14、A-07）：選系統 → 上車站 → 下車站（可加經由站）
// → 若有多條合理路徑必須自己選（BR-11）→ 日期、參與者 → 送出。
// 路徑在瀏覽器先算一次給使用者選；伺服器會重算並確認選的是其中一條。
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { recordRide, setRideDeleted } from "@/data/journal/record-actions";
import type { FuzzyDate } from "@/domain/journal/dates";
import {
  distinguishingMarker,
  findRouteOptions,
  type RouteEdge,
  type RouteOption,
} from "@/domain/rail/route";
import { useViewer } from "@/features/auth/viewer-context";
import {
  DateField,
  ParticipantsField,
  defaultParticipants,
  rememberParticipants,
  todayValue,
} from "./record-fields";
import { StationPicker, type PickableStation } from "./station-picker";

export type RideSystem = { code: string; nameZh: string };
export type RideStation = PickableStation & { system: string };
export type RideEdge = RouteEdge & { system: string };

const MAX_VIAS = 10;

export function RideForm({
  systems,
  stations,
  edges,
  initial,
}: {
  systems: RideSystem[];
  stations: RideStation[];
  edges: RideEdge[];
  initial: { system: string | null; from: string | null; to: string | null };
}) {
  const router = useRouter();
  const viewer = useViewer();
  const [system, setSystem] = useState(initial.system ?? "");
  const [from, setFrom] = useState<string | null>(initial.from);
  const [to, setTo] = useState<string | null>(initial.to);
  const [vias, setVias] = useState<string[]>([]);
  const [addingVia, setAddingVia] = useState(false);
  const [choice, setChoice] = useState<number | null>(null);
  const [date, setDate] = useState<FuzzyDate>(() => todayValue());
  const [participants, setParticipants] = useState<string[]>(
    () => viewer?.members.map((m) => m.userId) ?? [],
  );
  const [registerVisits, setRegisterVisits] = useState(true);
  const [trainNo, setTrainNo] = useState("");
  const [trainType, setTrainType] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!viewer) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 掛載後才讀得到上一次的參與者
    setParticipants(defaultParticipants(viewer.userId, viewer.members));
  }, [viewer]);

  const byCode = useMemo(() => new Map(stations.map((s) => [s.code, s])), [stations]);
  const systemStations = useMemo(
    () => stations.filter((s) => s.system === system),
    [stations, system],
  );
  const waypoints = useMemo(() => (from && to ? [from, ...vias, to] : []), [from, to, vias]);
  const route = useMemo(() => {
    if (waypoints.length < 2) return null;
    return findRouteOptions(
      edges.filter((e) => e.system === system),
      waypoints,
    );
  }, [edges, system, waypoints]);
  const options: RouteOption[] = route?.ok ? route.options : [];
  // 只有一條路徑時直接採用；多條時必須由使用者選（BR-11），不預設任何一條
  const selected =
    options.length === 1 ? options[0] : choice !== null ? options[choice] : undefined;

  if (!viewer) return null;
  const name = (code: string) => byCode.get(code)?.nameZh ?? code;

  const resetRoute = () => setChoice(null);
  const changeSystem = (code: string) => {
    setSystem(code);
    setFrom(null);
    setTo(null);
    setVias([]);
    resetRoute();
  };

  const submit = () => {
    if (!from || !to || !selected) return;
    setError(null);
    startTransition(async () => {
      try {
        const res = await recordRide({
          systemCode: system,
          waypoints,
          path: selected.stations,
          date,
          participants,
          registerVisits,
          trainNo: trainNo.trim() || null,
          trainType: trainType.trim() || null,
          note: note.trim() || null,
        });
        if (!res.ok) {
          setError(res.error);
          return;
        }
        rememberParticipants(viewer.userId, participants);
        const rideId = res.data.rideId;
        const km = (res.data.lengthM / 1000).toFixed(1);
        toast.success(`已登記乘車 ${name(from)}→${name(to)}（約 ${km} km）`, {
          duration: 5000,
          action: {
            label: "復原",
            onClick: async () => {
              const undo = await setRideDeleted(rideId, true).catch(() => null);
              if (undo?.ok) {
                toast("已復原，這筆乘車已刪除");
                router.push("/record/ride");
              } else toast.error("復原失敗，請到乘車紀錄頁刪除");
            },
          },
        });
        router.push(`/rides/${rideId}`);
      } catch {
        setError("網路連線失敗，表單內容已保留，請稍後再按一次「登記乘車」。");
      }
    });
  };

  return (
    <form
      className="space-y-5"
      aria-label="新增區間乘車"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="ride-system">鐵道系統</Label>
        <select
          id="ride-system"
          className="h-11 w-full rounded-md border bg-card px-3 text-sm"
          value={system}
          onChange={(e) => changeSystem(e.target.value)}
        >
          <option value="">請選擇</option>
          {systems.map((s) => (
            <option key={s.code} value={s.code}>
              {s.nameZh}
            </option>
          ))}
        </select>
        <p className="text-xs text-muted-foreground">跨系統（例如臺鐵轉捷運）請分段登記。</p>
      </div>

      {system && (
        <>
          <ChosenOrPicker
            label="上車站"
            value={from}
            name={name}
            stations={systemStations}
            onChange={(c) => {
              setFrom(c);
              resetRoute();
            }}
          />
          {vias.map((v, i) => (
            <div key={`${v}-${i}`} className="flex min-h-11 items-center gap-2 text-sm">
              <span className="text-muted-foreground">經由</span>
              <span className="flex-1 font-medium">{name(v)}</span>
              <Button
                type="button"
                variant="ghost"
                className="size-11"
                aria-label={`移除經由站${name(v)}`}
                onClick={() => {
                  setVias(vias.filter((_, j) => j !== i));
                  resetRoute();
                }}
              >
                <X aria-hidden="true" />
              </Button>
            </div>
          ))}
          {addingVia ? (
            <StationPicker
              label="經由站"
              showSystem={false}
              stations={systemStations}
              onPick={(c) => {
                setVias([...vias, c]);
                setAddingVia(false);
                resetRoute();
              }}
            />
          ) : (
            vias.length < MAX_VIAS && (
              <Button
                type="button"
                variant="outline"
                className="h-11"
                onClick={() => setAddingVia(true)}
              >
                加入經由站
              </Button>
            )
          )}
          <ChosenOrPicker
            label="下車站"
            value={to}
            name={name}
            stations={systemStations}
            onChange={(c) => {
              setTo(c);
              resetRoute();
            }}
          />
        </>
      )}

      {route && !route.ok && (
        <p role="status" className="rounded-md border border-dashed p-3 text-sm">
          {route.reason === "same-station-needs-via"
            ? "上下車同一站（例如繞一圈）時，請加入至少一個經由站，才知道走哪一條路。"
            : "路網資料無法連接這些車站，請確認車站或改選經由站。"}
        </p>
      )}

      {options.length > 0 && (
        <RouteChoices
          options={options}
          name={name}
          value={options.length === 1 ? 0 : choice}
          onChange={setChoice}
        />
      )}

      {selected && (
        <>
          <DateField value={date} onChange={setDate} />
          <ParticipantsField
            members={viewer.members}
            me={viewer.userId}
            value={participants}
            onChange={setParticipants}
          />
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input
              type="checkbox"
              className="size-5 accent-primary"
              checked={registerVisits}
              onChange={(e) => setRegisterVisits(e.target.checked)}
            />
            同時登記上下車站造訪（中途站只算「曾經過」）
          </label>
          <details className="rounded-md border px-3 py-2">
            <summary className="min-h-11 cursor-pointer content-center text-sm">
              選填：車次、車種、心得
            </summary>
            <div className="mt-2 space-y-3 pb-2">
              <div className="space-y-2">
                <Label htmlFor="ride-train-no">車次</Label>
                <Input
                  id="ride-train-no"
                  className="h-11"
                  maxLength={20}
                  value={trainNo}
                  onChange={(e) => setTrainNo(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="ride-train-type">車種</Label>
                <Input
                  id="ride-train-type"
                  className="h-11"
                  maxLength={40}
                  placeholder="例如：區間車、自強號"
                  value={trainType}
                  onChange={(e) => setTrainType(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="ride-note">心得</Label>
                <Textarea
                  id="ride-note"
                  maxLength={2000}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>
            </div>
          </details>
        </>
      )}

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button
        type="submit"
        className="h-11 w-full"
        disabled={pending || !selected || participants.length === 0}
      >
        {pending ? "登記中…" : "登記乘車"}
      </Button>
    </form>
  );
}

function ChosenOrPicker({
  label,
  value,
  name,
  stations,
  onChange,
}: {
  label: string;
  value: string | null;
  name: (code: string) => string;
  stations: PickableStation[];
  onChange: (code: string | null) => void;
}) {
  if (!value) {
    return <StationPicker label={label} showSystem={false} stations={stations} onPick={onChange} />;
  }
  return (
    <div className="flex min-h-11 items-center gap-2 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="flex-1 font-medium">{name(value)}</span>
      <Button type="button" variant="outline" className="h-11" onClick={() => onChange(null)}>
        更換
      </Button>
    </div>
  );
}

function RouteChoices({
  options,
  name,
  value,
  onChange,
}: {
  options: RouteOption[];
  name: (code: string) => string;
  value: number | null;
  onChange: (i: number) => void;
}) {
  const single = options.length === 1;
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-sm font-medium">
        {single ? "路徑" : "有多條路徑，請選擇實際搭乘的一條"}
      </legend>
      {options.map((o, i) => {
        const m = single ? null : distinguishingMarker(o, options);
        const via =
          m?.kind === "station"
            ? `經${name(m.code)}`
            : m?.kind === "edge"
              ? `經${name(m.a)}–${name(m.b)}`
              : "";
        const km = `${o.hasMissingLength ? "約 " : ""}${(o.lengthM / 1000).toFixed(1)} km`;
        return (
          <label
            key={o.stations.join(">")}
            className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm has-checked:border-primary"
          >
            <input
              type="radio"
              name="ride-route"
              className="size-5 accent-primary"
              checked={value === i}
              onChange={() => onChange(i)}
            />
            <span className="flex-1">
              {name(o.stations[0]!)}→{name(o.stations.at(-1)!)}
              {via && `（${via}）`}
              <span className="block text-xs text-muted-foreground">
                {o.stations.length} 站・{km}
              </span>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
