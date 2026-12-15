import type { Metadata } from "next";
import { Suspense } from "react";
import { Page, PageHeader } from "@/components/layout/page";
import { PageSkeleton } from "@/components/states/page-skeleton";
import { Button } from "@/components/ui/button";
import { listInvitations } from "@/data/journal/invitations-list";
import { requireOwner } from "@/data/journal/viewer";
import { revokeInvitation } from "@/data/journal/workspace-actions";
import { InviteForm } from "@/features/settings/invite-form";

export const metadata: Metadata = { title: "邀請成員" };

const STATE_LABEL = {
  pending: "等待使用",
  accepted: "已加入",
  revoked: "已撤銷",
  expired: "已過期",
} as const;
const dateFmt = new Intl.DateTimeFormat("zh-TW", {
  timeZone: "Asia/Taipei",
  dateStyle: "medium",
  timeStyle: "short",
});

export default function InvitePage() {
  return (
    <Page mode="explore">
      <PageHeader
        title="邀請成員"
        description="把連結傳給另一半；對方輸入寄到信箱的驗證碼後就會加入。"
      />
      <div className="px-4 md:max-w-xl md:px-8">
        <Suspense fallback={<PageSkeleton />}>
          <InviteContent />
        </Suspense>
      </div>
    </Page>
  );
}

async function InviteContent() {
  const viewer = await requireOwner();
  const invitations = await listInvitations(viewer.workspaceId);
  return (
    <div className="space-y-8">
      <InviteForm />
      <section className="space-y-2">
        <h2 className="font-bold">最近的邀請</h2>
        {invitations.length === 0 ? (
          <p className="text-sm text-muted-foreground">還沒有建立過邀請。</p>
        ) : (
          <ul className="divide-y rounded-xl border bg-card">
            {invitations.map((inv) => (
              <li key={inv.id} className="flex min-h-14 items-center gap-3 px-4 py-2">
                <span className="flex-1 text-sm">
                  <span className="block">{inv.invitedEmail ?? "不限定 Email"}</span>
                  <span className="block text-muted-foreground">
                    {STATE_LABEL[inv.state]}・到期 {dateFmt.format(new Date(inv.expiresAt))}
                  </span>
                </span>
                {inv.state === "pending" && (
                  <form action={revokeInvitation}>
                    <input type="hidden" name="id" value={inv.id} />
                    <Button type="submit" variant="outline" className="h-11">
                      撤銷
                    </Button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
