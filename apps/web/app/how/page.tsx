import type { Metadata } from "next";
import { ButtonLink } from "@/components/button";
import { PageShell } from "@/components/page-shell";
import { copy } from "@/content/copy";

export const metadata: Metadata = { title: copy.how.title };

export default function HowPage() {
  return (
    <PageShell>
      <div className="shell grid gap-x-16 gap-y-8 py-12 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:py-20">
        <div>
          <h1 className="font-display text-5xl leading-[1.05] sm:text-6xl lg:sticky lg:top-10">
            {copy.how.title}
          </h1>
        </div>
        <div>
          <ol className="border-b-2 border-ink">
            {copy.how.lines.map((line, i) => (
              <li
                key={line}
                className="grid grid-cols-[2.75rem_minmax(0,1fr)] items-baseline border-t-2 border-ink py-5 sm:grid-cols-[4.5rem_minmax(0,1fr)] sm:py-6"
              >
                <span aria-hidden="true" className="font-display text-2xl text-coral sm:text-4xl">
                  {i + 1}
                </span>
                <span className="text-xl leading-snug font-medium sm:text-2xl">{line}</span>
              </li>
            ))}
          </ol>
          <ButtonLink href="/demo" className="mt-8">
            {copy.how.try}
          </ButtonLink>
        </div>
      </div>
    </PageShell>
  );
}
