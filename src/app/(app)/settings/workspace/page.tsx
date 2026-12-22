import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { Page, PageHeader } from "@/components/layout/page";
import { PageSkeleton } from "@/components/states/page-skeleton";
import { Button } from "@/components/ui/button";
import { requireMember } from "@/data/journal/viewer";

export const metadata: Metadata = { title: "共享空間" };

export default function WorkspacePage() {
  return (
    <Page mode="explore">
      <PageHeader title="共享空間" description="兩人共同使用的私人空間。" />
      <div className="px-4 md:max-w-xl md:px-8">
        <Suspense fallback={<PageSkeleton />}>
          <WorkspaceContent />
        </Suspense>
      </div>
    </Page>
  );
}

async function WorkspaceContent() {
  const viewer = await requireMember("/settings/workspace");
  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <h2 className="font-bold">{viewer.workspaceName}</h2>
        <ul className="divide-y rounded-xl border bg-card">
          {viewer.members.map((m) => (
            <li key={m.userId} className="flex min-h-12 items-center justify-between px-4 py-2">
              <span>
                {m.displayName}
                {m.userId === viewer.userId && (
                  <span className="text-muted-foreground">（我）</span>
                )}
              </span>
              <span className="text-sm text-muted-foreground">
                {m.role === "owner" ? "建立者" : "成員"}
              </span>
            </li>
          ))}
        </ul>
      </section>
      {viewer.role === "owner" ? (
        <Button asChild className="h-11">
          <Link href="/settings/workspace/invite">邀請成員</Link>
        </Button>
      ) : (
        <p className="text-sm text-muted-foreground">只有建立者可以邀請新成員。</p>
      )}
    </div>
  );
}
