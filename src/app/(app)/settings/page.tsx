import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRightIcon } from "lucide-react";
import { Page, PageHeader } from "@/components/layout/page";

export const metadata: Metadata = { title: "設定" };

const ITEMS = [
  { href: "/settings/profile", title: "個人資料", description: "顯示名稱、預設足跡視角" },
  { href: "/settings/workspace", title: "共享空間", description: "成員與邀請另一半加入" },
  { href: "/settings/data/sources", title: "鐵道資料來源與授權", description: "資料出處與顯名" },
] as const;

export default function SettingsPage() {
  return (
    <Page mode="explore">
      <PageHeader
        title="設定"
        description="帳號、共享空間與資料管理。資料匯出與備份在 Phase 7 提供。"
      />
      <section aria-label="設定項目">
        <ul className="mx-4 divide-y rounded-xl border bg-card md:mx-8 md:max-w-xl">
          {ITEMS.map((item) => (
            <li key={item.href}>
              <Link
                href={item.href}
                className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-muted/50"
              >
                <span className="flex-1">
                  <span className="block font-medium">{item.title}</span>
                  <span className="block text-sm text-muted-foreground">{item.description}</span>
                </span>
                <ChevronRightIcon aria-hidden="true" className="size-5 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </Page>
  );
}
