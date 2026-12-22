"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateProfile, type ProfileFormState } from "@/data/journal/workspace-actions";
import { VIEW_LABELS, VIEWS, type ViewKey } from "@/domain/journal/view";

export function ProfileForm({
  displayName,
  defaultView,
}: {
  displayName: string;
  defaultView: ViewKey;
}) {
  const [state, action, pending] = useActionState<ProfileFormState, FormData>(updateProfile, {});
  return (
    <form action={action} className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor="displayName">顯示名稱</Label>
        <Input
          id="displayName"
          name="displayName"
          defaultValue={displayName}
          maxLength={40}
          required
          className="h-11"
        />
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">預設足跡視角（探索地圖與統計）</legend>
        <div className="grid grid-cols-2 gap-2">
          {VIEWS.map((v) => (
            <label
              key={v}
              className="flex min-h-11 items-center gap-2 rounded-md border px-3 has-checked:border-primary"
            >
              <input type="radio" name="defaultView" value={v} defaultChecked={v === defaultView} />
              {VIEW_LABELS[v]}
            </label>
          ))}
        </div>
      </fieldset>
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      {state.saved && (
        <p role="status" className="text-sm text-muted-foreground">
          已儲存。
        </p>
      )}
      <Button type="submit" className="h-11" disabled={pending}>
        {pending ? "儲存中…" : "儲存"}
      </Button>
    </form>
  );
}
