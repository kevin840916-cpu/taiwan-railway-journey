"use client";
// 單次造訪的編輯、刪除與復原（ROUTES §3 /visits/[visitId]）。刪除為軟刪除，可隨時復原。
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { setVisitDeleted, updateVisit } from "@/data/journal/record-actions";
import { ARRIVAL_MODE_LABELS, ARRIVAL_MODES, type ArrivalMode } from "@/domain/journal/arrival";
import type { FuzzyDate } from "@/domain/journal/dates";
import { useViewer } from "@/features/auth/viewer-context";
import { DateField, ParticipantsField } from "./record-fields";

export type EditableVisit = {
  id: string;
  date: FuzzyDate;
  participants: string[];
  siteKey: string | null;
  arrivalMode: ArrivalMode | null;
  note: string;
  deleted: boolean;
};

export function VisitEditForm({
  visit,
  sites,
}: {
  visit: EditableVisit;
  sites: { key: string; label: string }[];
}) {
  const router = useRouter();
  const viewer = useViewer();
  const [state, setState] = useState(visit);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  if (!viewer) return null;

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done: () => void) => {
    setError(null);
    startTransition(async () => {
      try {
        const res = await fn();
        if (!res.ok) setError(res.error ?? "儲存失敗");
        else done();
      } catch {
        setError("網路連線失敗，表單內容已保留，請稍後再試。");
      }
    });
  };

  if (visit.deleted) {
    return (
      <div role="status" className="space-y-3 rounded-md border border-destructive/40 p-4">
        <p>這筆造訪已刪除，不列入任何統計。</p>
        <Button
          className="h-11"
          disabled={pending}
          onClick={() =>
            run(
              () => setVisitDeleted(visit.id, false),
              () => {
                toast.success("已復原這筆造訪");
                router.refresh();
              },
            )
          }
        >
          復原
        </Button>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <form
      className="space-y-4"
      aria-label="編輯造訪"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () =>
            updateVisit(visit.id, {
              siteKey: state.siteKey,
              date: state.date,
              participants: state.participants,
              arrivalMode: state.arrivalMode,
              note: state.note || null,
            }),
          () => {
            toast.success("已儲存");
            router.refresh();
          },
        );
      }}
    >
      <DateField value={state.date} onChange={(date) => setState({ ...state, date })} />
      <ParticipantsField
        members={viewer.members}
        me={viewer.userId}
        value={state.participants}
        onChange={(participants) => setState({ ...state, participants })}
      />
      {sites.length > 1 && (
        <div className="space-y-2">
          <Label htmlFor="visit-site">站址</Label>
          <select
            id="visit-site"
            className="h-11 w-full rounded-md border bg-card px-3 text-sm"
            value={state.siteKey ?? ""}
            onChange={(e) => setState({ ...state, siteKey: e.target.value })}
          >
            {sites.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="space-y-2">
        <Label htmlFor="visit-mode">交通方式</Label>
        <select
          id="visit-mode"
          className="h-11 w-full rounded-md border bg-card px-3 text-sm"
          value={state.arrivalMode ?? ""}
          onChange={(e) =>
            setState({ ...state, arrivalMode: (e.target.value || null) as ArrivalMode | null })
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
        <Label htmlFor="visit-note">心得</Label>
        <Textarea
          id="visit-note"
          maxLength={2000}
          value={state.note}
          onChange={(e) => setState({ ...state, note: e.target.value })}
        />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className="h-11" disabled={pending || !state.participants.length}>
          {pending ? "儲存中…" : "儲存"}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-11 text-destructive"
          disabled={pending}
          onClick={() =>
            run(
              () => setVisitDeleted(visit.id, true),
              () => {
                toast("已刪除這筆造訪", {
                  duration: 5000,
                  action: {
                    label: "復原",
                    onClick: () => {
                      void setVisitDeleted(visit.id, false).then(() => router.refresh());
                    },
                  },
                });
                router.refresh();
              },
            )
          }
        >
          刪除
        </Button>
      </div>
    </form>
  );
}
