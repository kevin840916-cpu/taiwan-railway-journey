import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { checkInvitation } from "@/data/auth/invitations";
import { getViewer } from "@/data/journal/viewer";
import { InviteForm } from "@/features/auth/auth-forms";

export const metadata: Metadata = { title: "接受邀請" };

// UI_SPEC §10：驗證邀請 → 輸入名稱與 Email → 驗證碼 → 加入。無效時說明原因。
export default function InvitePage({ params }: PageProps<"/invite/[token]">) {
  return (
    <Suspense fallback={<div className="h-48" aria-busy="true" />}>
      <InviteContent params={params} />
    </Suspense>
  );
}

async function InviteContent({ params }: Pick<PageProps<"/invite/[token]">, "params">) {
  const { token } = await params;
  const [status, viewer] = await Promise.all([checkInvitation(token), getViewer()]);

  if (viewer.kind === "member") {
    return (
      <Notice title="你已經是成員了">
        <Button asChild className="h-11 w-full">
          <Link href="/map">前往探索地圖</Link>
        </Button>
      </Notice>
    );
  }
  if (status.kind !== "valid") {
    return (
      <Notice title="無法使用這個邀請">
        <p role="alert" className="text-sm text-muted-foreground">
          {status.message}
        </p>
        <Button asChild variant="outline" className="h-11 w-full">
          <Link href="/login">前往登入</Link>
        </Button>
      </Notice>
    );
  }
  return (
    <section className="space-y-4 rounded-xl border bg-card p-5 shadow-sm">
      <div className="space-y-1">
        <h1 className="text-lg font-bold">加入「{status.workspaceName}」</h1>
        <p className="text-sm text-muted-foreground">
          填寫名稱與 Email，輸入寄到信箱的驗證碼後就會加入共享空間。
        </p>
      </div>
      <InviteForm token={token} invitedEmail={status.invitedEmail} />
    </section>
  );
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4 rounded-xl border bg-card p-5 shadow-sm">
      <h1 className="text-lg font-bold">{title}</h1>
      {children}
    </section>
  );
}
