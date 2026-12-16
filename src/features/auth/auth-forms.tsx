"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  finishInvite,
  sendLoginCode,
  startInvite,
  verifyLoginCode,
  type AuthFormState,
} from "@/data/auth/actions";

function FormMessage({ state }: { state: AuthFormState }) {
  if (state.error) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {state.error}
      </p>
    );
  }
  if (state.step === "code" && state.notice) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {state.notice}
      </p>
    );
  }
  return null;
}

function CodeField() {
  return (
    <div className="space-y-2">
      <Label htmlFor="code">6 位數驗證碼</Label>
      <Input
        id="code"
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="\d{6}"
        maxLength={6}
        required
        autoFocus
        className="h-11 text-center text-lg tracking-[0.5em]"
      />
    </div>
  );
}

/** 登入：Email → 6 位數驗證碼（D-20）。沒有註冊按鈕。 */
export function LoginForm({ next }: { next?: string }) {
  const [emailState, sendAction, sending] = useActionState(sendLoginCode, { step: "email" });
  const [codeState, verifyAction, verifying] = useActionState(verifyLoginCode, emailState);
  const state = codeState.step === "code" && codeState.error ? codeState : emailState;

  if (emailState.step === "email") {
    return (
      <form action={sendAction} className="space-y-4" aria-label="登入">
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            defaultValue={emailState.email}
            required
            className="h-11"
          />
        </div>
        <FormMessage state={emailState} />
        <Button type="submit" className="h-11 w-full" disabled={sending}>
          {sending ? "寄送中…" : "寄送驗證碼"}
        </Button>
        <p className="text-xs text-muted-foreground">本站不開放註冊，只有受邀的成員可以登入。</p>
      </form>
    );
  }

  return (
    <form action={verifyAction} className="space-y-4" aria-label="輸入驗證碼">
      <p className="text-sm">
        驗證碼寄到 <strong className="break-all">{emailState.email}</strong>
      </p>
      <input type="hidden" name="email" value={emailState.email} />
      <input type="hidden" name="next" value={next ?? ""} />
      <CodeField />
      <FormMessage state={state} />
      <Button type="submit" className="h-11 w-full" disabled={verifying}>
        {verifying ? "確認中…" : "登入"}
      </Button>
      <Button
        type="submit"
        variant="ghost"
        className="h-11 w-full"
        formAction={sendAction}
        formNoValidate
        disabled={sending}
      >
        重寄驗證碼
      </Button>
    </form>
  );
}

/** 接受邀請：顯示名稱＋Email → 驗證碼 → 加入共享空間。 */
export function InviteForm({
  token,
  invitedEmail,
}: {
  token: string;
  invitedEmail: string | null;
}) {
  const [startState, startAction, starting] = useActionState(startInvite, { step: "email" });
  const [finishState, finishAction, finishing] = useActionState(finishInvite, startState);

  if (startState.step === "email") {
    return (
      <form action={startAction} className="space-y-4" aria-label="接受邀請">
        <input type="hidden" name="token" value={token} />
        <div className="space-y-2">
          <Label htmlFor="displayName">你的顯示名稱</Label>
          <Input id="displayName" name="displayName" maxLength={40} required className="h-11" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            defaultValue={invitedEmail ?? startState.email}
            readOnly={invitedEmail !== null}
            required
            className="h-11"
          />
        </div>
        <FormMessage state={startState} />
        <Button type="submit" className="h-11 w-full" disabled={starting}>
          {starting ? "寄送中…" : "寄送驗證碼"}
        </Button>
      </form>
    );
  }

  return (
    <form action={finishAction} className="space-y-4" aria-label="輸入驗證碼">
      <p className="text-sm">
        驗證碼寄到 <strong className="break-all">{startState.email}</strong>
      </p>
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="email" value={startState.email} />
      <input type="hidden" name="displayName" value={startState.displayName ?? ""} />
      <CodeField />
      <FormMessage state={finishState.error ? finishState : startState} />
      <Button type="submit" className="h-11 w-full" disabled={finishing}>
        {finishing ? "加入中…" : "加入共享空間"}
      </Button>
    </form>
  );
}
