import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { signOut } from "@/data/auth/actions";
import { getViewer } from "@/data/journal/viewer";

export const metadata: Metadata = { title: "等待加入" };

// 已登入但尚未加入共享空間（ROUTES §4、UI_SPEC §10）。
export default function WaitingPage() {
  return (
    <Suspense fallback={<div className="h-48" aria-busy="true" />}>
      <WaitingContent />
    </Suspense>
  );
}

async function WaitingContent() {
  const viewer = await getViewer();
  if (viewer.kind === "anonymous") redirect("/login");
  if (viewer.kind === "member") redirect("/map");
  return (
    <section className="space-y-4 rounded-xl border bg-card p-5 shadow-sm">
      <h1 className="text-lg font-bold">還沒有加入共享空間</h1>
      <p className="text-sm text-muted-foreground">
        你已登入{viewer.email ? `（${viewer.email}）` : ""}
        ，但還不是任何共享空間的成員。請向另一半索取邀請連結。
      </p>
      <form action={signOut}>
        <Button type="submit" variant="outline" className="h-11 w-full">
          登出
        </Button>
      </form>
    </section>
  );
}
