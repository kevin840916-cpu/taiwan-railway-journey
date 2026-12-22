"use client";

import { useActionState } from "react";
import { CopyIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createInvitation, type InviteFormState } from "@/data/journal/workspace-actions";

/** 建立邀請：連結只顯示這一次（資料庫只存雜湊，之後無法再查到原始連結）。 */
export function InviteForm() {
  const [state, action, pending] = useActionState<InviteFormState, FormData>(createInvitation, {});
  // invitePath 只會在瀏覽器送出表單後出現（初始狀態為空），伺服器端渲染時不會走到 window。
  const link =
    state.invitePath && typeof window !== "undefined"
      ? `${window.location.origin}${state.invitePath}`
      : null;

  return (
    <div className="space-y-4">
      <form action={action} className="space-y-3">
        <div className="space-y-2">
          <Label htmlFor="invite-email">受邀者 Email（選填，填了就只有這個 Email 能使用）</Label>
          <Input id="invite-email" name="email" type="email" autoComplete="off" className="h-11" />
        </div>
        {state.error && (
          <p role="alert" className="text-sm text-destructive">
            {state.error}
          </p>
        )}
        <Button type="submit" className="h-11" disabled={pending}>
          {pending ? "建立中…" : "建立邀請連結"}
        </Button>
      </form>
      {link && (
        <div
          role="status"
          className="space-y-2 rounded-lg border border-primary/40 bg-primary/5 p-3"
        >
          <p className="text-sm font-medium">
            邀請連結（7 天內有效、只能使用一次，離開此頁後無法再顯示）：
          </p>
          <p className="font-mono text-xs break-all" data-testid="invite-link">
            {link}
          </p>
          <Button
            type="button"
            variant="outline"
            className="h-11"
            onClick={() => {
              void navigator.clipboard.writeText(link).then(
                () => toast.success("已複製邀請連結"),
                () => toast.error("無法複製，請手動選取連結"),
              );
            }}
          >
            <CopyIcon aria-hidden="true" />
            複製連結
          </Button>
        </div>
      )}
    </div>
  );
}
