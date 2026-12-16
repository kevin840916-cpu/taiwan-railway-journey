import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getViewer } from "@/data/journal/viewer";
import { LoginForm } from "@/features/auth/auth-forms";
import { safeNextPath } from "@/lib/public-paths";

export const metadata: Metadata = { title: "登入" };

// UI_SPEC §10：Email → 6 位數驗證碼。已登入者直接導向原頁面。
export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <Suspense fallback={<div className="h-48" aria-busy="true" />}>
      <LoginContent searchParams={searchParams} />
    </Suspense>
  );
}

async function LoginContent({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? params.next : undefined;
  const viewer = await getViewer();
  if (viewer.kind !== "anonymous") redirect(safeNextPath(next));
  return (
    <section className="space-y-4 rounded-xl border bg-card p-5 shadow-sm">
      <h1 className="text-lg font-bold">登入</h1>
      <LoginForm next={next} />
    </section>
  );
}
