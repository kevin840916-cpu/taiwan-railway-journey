"use client";
// 單次乘車的編輯、刪除與復原（ROUTES §3 /rides/[rideId]）。路徑不能改：要改請刪除後重新登記，
// 以免路段與隨乘車登記的造訪對不上。刪除時隨乘車登記的造訪一起刪除，復原時一起復原。
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { setRideDeleted, updateRide } from "@/data/journal/record-actions";
import type { FuzzyDate } from "@/domain/journal/dates";
import { useViewer } from "@/features/auth/viewer-context";
import { DateField, ParticipantsField } from "./record-fields";

export type EditableRide = {
  id: string;
  date: FuzzyDate;
  participants: string[];
  trainNo: string;
  trainType: string;
  note: string;
  deleted: boolean;
};

export function RideEditForm({ ride }: { ride: EditableRide }) {
  const router = useRouter();
  const viewer = useViewer();
  const [state, setState] = useState(ride);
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
  const errorLine = error && (
    <p role="alert" className="text-sm text-destructive">
      {error}
    </p>
  );

  if (ride.deleted) {
    return (
      <div role="status" className="space-y-3 rounded-md border border-destructive/40 p-4">
        <p>這筆乘車已刪除（連同隨乘車登記的造訪），不列入任何統計。</p>
        <Button
          className="h-11"
          disabled={pending}
          onClick={() =>
            run(
              () => setRideDeleted(ride.id, false),
              () => {
                toast.success("已復原這筆乘車");
                router.refresh();
              },
            )
          }
        >
          復原
        </Button>
        {errorLine}
      </div>
    );
  }

  return (
    <form
      className="space-y-4"
      aria-label="編輯乘車"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () =>
            updateRide(ride.id, {
              date: state.date,
              participants: state.participants,
              trainNo: state.trainNo.trim() || null,
              trainType: state.trainType.trim() || null,
              note: state.note.trim() || null,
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
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="ride-train-no">車次</Label>
          <Input
            id="ride-train-no"
            className="h-11"
            maxLength={20}
            value={state.trainNo}
            onChange={(e) => setState({ ...state, trainNo: e.target.value })}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="ride-train-type">車種</Label>
          <Input
            id="ride-train-type"
            className="h-11"
            maxLength={40}
            value={state.trainType}
            onChange={(e) => setState({ ...state, trainType: e.target.value })}
          />
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="ride-note">心得</Label>
        <Textarea
          id="ride-note"
          maxLength={2000}
          value={state.note}
          onChange={(e) => setState({ ...state, note: e.target.value })}
        />
      </div>
      {errorLine}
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
              () => setRideDeleted(ride.id, true),
              () => {
                toast("已刪除這筆乘車", {
                  duration: 5000,
                  action: {
                    label: "復原",
                    onClick: () => {
                      void setRideDeleted(ride.id, false).then(() => router.refresh());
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
