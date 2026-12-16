"use client";
// 快速登記造訪（UI_SPEC §2，驗收 4-7～4-9）：預填今天與上一次的參與者，按「完成」即可，共 3 次點擊。
// 送出後 5 秒內可復原；送出失敗時保留表單內容（含重新整理頁面，存在 sessionStorage）。
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { recordVisit, setVisitDeleted } from "@/data/journal/record-actions";
import { ARRIVAL_MODE_LABELS, ARRIVAL_MODES, type ArrivalMode } from "@/domain/journal/arrival";
import type { FuzzyDate } from "@/domain/journal/dates";
import {
  DateField,
  ParticipantsField,
  defaultParticipants,
  rememberParticipants,
  todayValue,
  type MemberOption,
} from "./record-fields";

export type VisitStation = {
  code: string;
  nameZh: string;
  systemName: string;
  /** 站址選項；只有一個站址時不顯示選擇 */
  sites: { key: string; label: string }[];
};

type Draft = {
  date: FuzzyDate;
  participants: string[];
  siteKey: string | null;
  arrivalMode: ArrivalMode | null;
  note: string;
};

const draftKey = (code: string) => `trj:draft:visit:${code}`;

function loadDraft(code: string): Draft | null {
  try {
    const raw = window.sessionStorage.getItem(draftKey(code));
    return raw ? (JSON.parse(raw) as Draft) : null;
  } catch {
    return null;
  }
}

export function QuickVisitForm({
  station,
  members,
  me,
  onDone,
  onCancel,
}: {
  station: VisitStation;
  members: MemberOption[];
  me: string;
  /** 成功或復原後呼叫，讓地圖重新取得狀態 */
  onDone?: () => void;
  onCancel?: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => ({
    date: todayValue(),
    participants: members.map((m) => m.userId),
    siteKey: station.sites.length > 1 ? (station.sites[0]?.key ?? null) : null,
    arrivalMode: null,
    note: "",
  }));
  const [error, setError] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);
  const [pending, startTransition] = useTransition();

  // 瀏覽器端才讀得到上一次的參與者與未送出的草稿
  useEffect(() => {
    const saved = loadDraft(station.code);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 只在掛載時從瀏覽器儲存還原一次
    setDraft((d) => saved ?? { ...d, participants: defaultParticipants(me, members) });
    setRestored(saved !== null);
  }, [station.code, me, members]);

  const update = (patch: Partial<Draft>) => {
    setDraft((d) => {
      const next = { ...d, ...patch };
      try {
        window.sessionStorage.setItem(draftKey(station.code), JSON.stringify(next));
      } catch {
        // 無法保存草稿時仍可正常送出
      }
      return next;
    });
  };

  const submit = () => {
    setError(null);
    startTransition(async () => {
      try {
        const res = await recordVisit({
          stationCode: station.code,
          siteKey: draft.siteKey,
          date: draft.date,
          participants: draft.participants,
          arrivalMode: draft.arrivalMode,
          note: draft.note || null,
        });
        if (!res.ok) {
          setError(res.error);
          return;
        }
        try {
          window.sessionStorage.removeItem(draftKey(station.code));
        } catch {
          // 忽略
        }
        rememberParticipants(me, draft.participants);
        const visitId = res.data.visitId;
        toast.success(
          res.data.firstUnlock
            ? `已解鎖 ${res.data.stationName}站`
            : `已登記 ${res.data.stationName}站造訪`,
          {
            duration: 5000,
            action: {
              label: "復原",
              onClick: async () => {
                const undo = await setVisitDeleted(visitId, true).catch(() => null);
                if (undo?.ok) {
                  toast("已復原，這筆造訪已刪除");
                  onDone?.();
                } else {
                  toast.error("復原失敗，請到車站頁刪除這筆造訪");
                }
              },
            },
          },
        );
        onDone?.();
      } catch {
        // 網路中斷等：Server Action 本身失敗，表單內容仍在畫面與 sessionStorage（4-9）
        setError("網路連線失敗，表單內容已保留，請稍後再按一次「完成」。");
      }
    });
  };

  return (
    <form
      className="space-y-4"
      aria-label={`登記造訪${station.nameZh}站`}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div>
        <p className="font-bold">
          登記造訪：{station.nameZh}
          <span className="ml-1 text-sm font-normal text-muted-foreground">
            （{station.systemName}）
          </span>
        </p>
        {restored && <p className="text-sm text-muted-foreground">已還原上次未送出的內容。</p>}
      </div>

      <DateField value={draft.date} onChange={(date) => update({ date })} />
      <ParticipantsField
        members={members}
        me={me}
        value={draft.participants}
        onChange={(participants) => update({ participants })}
      />

      {station.sites.length > 1 && (
        <div className="space-y-2">
          <Label htmlFor={`site-${station.code}`}>站址</Label>
          <select
            id={`site-${station.code}`}
            className="h-11 w-full rounded-md border bg-card px-3 text-sm"
            value={draft.siteKey ?? ""}
            onChange={(e) => update({ siteKey: e.target.value })}
          >
            {station.sites.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      )}

      <details className="rounded-md border px-3 py-2">
        <summary className="min-h-11 cursor-pointer content-center text-sm">
          選填：交通方式、心得
        </summary>
        <div className="mt-2 space-y-3 pb-2">
          <div className="space-y-2">
            <Label htmlFor={`mode-${station.code}`}>交通方式</Label>
            <select
              id={`mode-${station.code}`}
              className="h-11 w-full rounded-md border bg-card px-3 text-sm"
              value={draft.arrivalMode ?? ""}
              onChange={(e) =>
                update({ arrivalMode: (e.target.value || null) as ArrivalMode | null })
              }
            >
              <option value="">不記錄</option>
              {ARRIVAL_MODES.map((m) => (
                <option key={m} value={m}>
                  {ARRIVAL_MODE_LABELS[m]}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`note-${station.code}`}>心得</Label>
            <Textarea
              id={`note-${station.code}`}
              maxLength={2000}
              value={draft.note}
              onChange={(e) => update({ note: e.target.value })}
            />
          </div>
        </div>
      </details>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button
          type="submit"
          className="h-11 flex-1"
          disabled={pending || !draft.participants.length}
        >
          {pending ? "儲存中…" : "完成"}
        </Button>
        {onCancel && (
          <Button type="button" variant="outline" className="h-11" onClick={onCancel}>
            取消
          </Button>
        )}
      </div>
    </form>
  );
}
