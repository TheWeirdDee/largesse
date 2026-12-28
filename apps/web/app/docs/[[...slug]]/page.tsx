import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Blocks } from "@/components/docs/blocks";
import { CopyText } from "@/components/docs/copy-text";
import { DocsLink } from "@/components/docs/link";
import { Outline } from "@/components/docs/outline";
import { Text } from "@/components/docs/text";
import { allPages } from "@/content/docs";
import { frame } from "@/content/docs/frame";
import { type DocsPage, headingsOf, hrefOf, markdownOf } from "@/lib/docs";
import { SOURCE_URL } from "@/lib/network";

interface Props {
  params: Promise<{ slug?: string[] }>;
}

const placeOf = ({ slug = [] }: { slug?: string[] }) =>
  allPages.findIndex(({ page }) => page.slug === slug.join("/"));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const place = allPages[placeOf(await params)];
  return place ? { title: place.page.title, description: place.page.lead } : {};
}

export default async function DocsArticle({ params }: Props) {
  const at = placeOf(await params);
  const place = allPages[at];
  if (!place) notFound();
  const { page, group, tab } = place;
  const headings = headingsOf(page);
  // Inside a tab only: the last page for guests doesn't lead into the server's insides.
  const near = (step: number) =>
    allPages[at + step]?.tab === tab ? allPages[at + step]?.page : undefined;

  return (
    <div className="xl:grid xl:grid-cols-[minmax(0,44rem)_13rem] xl:justify-between xl:gap-12">
      <main id="content" className="mx-auto w-full max-w-[44rem] pt-8 pb-16 lg:pt-10 xl:mx-0">
        <div className="flex items-center justify-between gap-6">
          <p className="font-[680] text-brick">{group.title}</p>
          <CopyText
            text={markdownOf(page, process.env.NEXT_PUBLIC_SITE_URL ?? "")}
            label={frame.copyPage}
            tone="bare"
            className="no-print -mr-4 shrink-0"
          />
        </div>
        <h1 className="headline mt-1 text-[clamp(2rem,5vw,2.75rem)]">{page.title}</h1>
        <p className="mt-4 mb-8 border-b border-ink/20 pb-8 text-xl leading-snug text-ink-soft">
          <Text>{page.lead}</Text>
        </p>
        <Blocks blocks={page.body} />
        <nav aria-label={frame.around} className="no-print mt-14 grid gap-3 sm:grid-cols-2">
          <Near page={near(-1)} label={frame.previous} />
          <Near page={near(1)} label={frame.next} forward />
        </nav>
        <p className="no-print mt-8 border-t border-ink/20 pt-5 text-ink-soft">
          {frame.mistake}{" "}
          <a href={`${SOURCE_URL}/issues`} className="link font-[620] text-ink">
            {frame.tellUs}
          </a>
        </p>
      </main>
      <div className="no-print sticky top-27 hidden max-h-[calc(100svh-6.75rem)] self-start overflow-y-auto py-10 xl:block">
        {headings.length > 1 ? <Outline key={page.slug} headings={headings} /> : null}
      </div>
    </div>
  );
}

function Near({
  page,
  label,
  forward = false,
}: {
  page: DocsPage | undefined;
  label: string;
  forward?: boolean;
}) {
  if (!page) return <span className="hidden sm:block" />;
  const Arrow = forward ? ChevronRight : ChevronLeft;
  return (
    <DocsLink
      href={hrefOf(page)}
      className={`flex items-center gap-3 rounded-slip border border-ink/20 p-4 hover:border-brick ${forward ? "flex-row-reverse text-right" : ""}`}
    >
      <Arrow aria-hidden="true" className="size-5 shrink-0 text-brick" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-ink-soft">{label}</span>
        <span className="font-[700]">{page.nav}</span>
      </span>
    </DocsLink>
  );
}
