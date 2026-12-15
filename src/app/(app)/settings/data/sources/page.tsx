import type { Metadata } from "next";
import { ExternalLinkIcon } from "lucide-react";
import { Page, PageHeader } from "@/components/layout/page";
import { Badge } from "@/components/ui/badge";
import { CONFIDENCE_LABELS, formatIsoDate, listDataSources } from "@/data/rail/data-sources";

export const metadata: Metadata = { title: "資料來源與授權" };

// 驗收 2-11：顯示各來源的授權與顯名文字。內容來自版控的系統種子檔，未確認的授權如實標示。
export default function DataSourcesPage() {
  const sources = listDataSources();
  return (
    <Page mode="explore">
      <PageHeader
        title="資料來源與授權"
        description="鐵道主資料的來源、授權條款與顯名文字。授權標示為「未確認」的來源，取得正式條款前不會公開散布其資料。"
      />
      <section aria-label="資料來源列表" className="px-4 pb-8 md:px-8">
        <ul className="grid gap-4 lg:grid-cols-2">
          {sources.map((s) => {
            const confidence = CONFIDENCE_LABELS[s.defaultConfidence];
            return (
              <li
                key={s.code}
                data-source={s.code}
                className="flex flex-col gap-3 rounded-md bg-card p-4 text-sm ring-1 ring-foreground/10"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h2 className="text-base font-semibold">
                    {s.url ? (
                      <a
                        href={s.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-11 items-center gap-1 underline-offset-4 hover:underline"
                      >
                        {s.name}
                        <ExternalLinkIcon aria-hidden className="size-4 shrink-0" />
                        <span className="sr-only">（另開新視窗）</span>
                      </a>
                    ) : (
                      <span className="inline-flex min-h-11 items-center">{s.name}</span>
                    )}
                  </h2>
                  <Badge variant="outline" title={confidence.description}>
                    預設可信度：{confidence.label}
                  </Badge>
                </div>
                <dl className="grid gap-2 sm:grid-cols-[6rem_1fr]">
                  <dt className="font-medium text-muted-foreground">授權</dt>
                  <dd>
                    {s.license}
                    {s.licenseUrl && (
                      <>
                        {" "}
                        <a
                          href={s.licenseUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline underline-offset-4"
                        >
                          條款全文<span className="sr-only">（另開新視窗）</span>
                        </a>
                      </>
                    )}
                  </dd>
                  <dt className="font-medium text-muted-foreground">顯名文字</dt>
                  <dd>{s.attributionText ?? "尚未確認（取得授權條款後補上）"}</dd>
                  {s.accessNotes && (
                    <>
                      <dt className="font-medium text-muted-foreground">用途說明</dt>
                      <dd>{s.accessNotes}</dd>
                    </>
                  )}
                  <dt className="font-medium text-muted-foreground">最後確認</dt>
                  <dd>{s.lastCheckedOn ? formatIsoDate(s.lastCheckedOn) : "不適用"}</dd>
                </dl>
              </li>
            );
          })}
        </ul>
      </section>
    </Page>
  );
}
