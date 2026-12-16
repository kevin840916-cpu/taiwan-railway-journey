import type { Metadata } from "next";
import { Suspense } from "react";
import { Page, PageHeader } from "@/components/layout/page";
import { PageSkeleton } from "@/components/states/page-skeleton";
import { requireMember } from "@/data/journal/viewer";
import { ProfileForm } from "@/features/settings/profile-form";

export const metadata: Metadata = { title: "個人資料" };

export default function ProfilePage() {
  return (
    <Page mode="explore">
      <PageHeader title="個人資料" description="顯示名稱會出現在另一半的畫面與紀錄的參與者中。" />
      <div className="px-4 md:max-w-xl md:px-8">
        <Suspense fallback={<PageSkeleton />}>
          <ProfileContent />
        </Suspense>
      </div>
    </Page>
  );
}

async function ProfileContent() {
  const viewer = await requireMember("/settings/profile");
  return <ProfileForm displayName={viewer.displayName} defaultView={viewer.defaultView} />;
}
