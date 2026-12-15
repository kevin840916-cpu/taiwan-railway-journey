"use client";
// 足跡視角切換（UI_SPEC §0.2、BR-51～53）：兩人共同（預設）｜我的｜另一半的｜任一人。
import { useId } from "react";
import { VIEWS, VIEW_LABELS, type ViewKey } from "@/domain/journal/view";
import type { MemberOption } from "./record-fields";

export function viewLabel(view: ViewKey, me: string, members: MemberOption[]): string {
  if (view !== "partner") return VIEW_LABELS[view];
  const others = members.filter((m) => m.userId !== me);
  return others.length === 1 ? `${others[0]!.displayName}的` : VIEW_LABELS.partner;
}

export function ViewSwitcher({
  value,
  onChange,
  me,
  members,
  className,
}: {
  value: ViewKey;
  onChange: (v: ViewKey) => void;
  me: string;
  members: MemberOption[];
  className?: string;
}) {
  const id = useId();
  const alone = members.length < 2;
  return (
    <div className={className}>
      <label htmlFor={id} className="sr-only">
        足跡視角
      </label>
      <select
        id={id}
        className="h-11 rounded-md border bg-card px-3 text-sm shadow-sm"
        value={value}
        onChange={(e) => onChange(e.target.value as ViewKey)}
        aria-describedby={alone ? `${id}-hint` : undefined}
      >
        {VIEWS.map((v) => (
          <option key={v} value={v}>
            視角：{viewLabel(v, me, members)}
          </option>
        ))}
      </select>
      {alone && (
        <span id={`${id}-hint`} className="sr-only">
          另一半加入共享空間前，所有視角都只顯示你的足跡。
        </span>
      )}
    </div>
  );
}
