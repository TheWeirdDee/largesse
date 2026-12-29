import { Code2 } from "lucide-react";
import type { ReactNode } from "react";
import { HomeLink } from "@/components/brand";
import { ButtonLink } from "@/components/button";
import { DocsLink } from "@/components/docs/link";
import { DocsMenu, DocsPages, DocsTabs, type MenuTab } from "@/components/docs/menu";
import { DocsSearch } from "@/components/docs/search";
import { copy } from "@/content/copy";
import { tabs } from "@/content/docs";
import { frame } from "@/content/docs/frame";
import { hrefOf } from "@/lib/docs";
import { SOURCE_URL } from "@/lib/network";

const menu: MenuTab[] = tabs.map(({ title, groups }) => {
  const first = groups[0]?.pages[0];
  return {
    title,
    href: first ? hrefOf(first) : "/docs",
    groups: groups.map((group) => ({
      title: group.title,
      pages: group.pages.map((page) => ({ href: hrefOf(page), nav: page.nav, icon: page.icon })),
    })),
  };
});

export default function DocsLayout({ children }: { children: ReactNode }) {
  return (
    <div data-docs className="ground-light min-h-svh">
      <header className="no-print ground-light sticky top-0 z-40 border-b border-ink/20">
        <a
          href="#content"
          className="absolute top-2 left-4 z-50 -translate-y-24 bg-ink px-4 py-2 font-[650] text-paper-light focus:translate-y-0"
        >
          {copy.site.skip}
        </a>
        <div className="shell flex h-16 items-center gap-3 sm:gap-6">
          <div className="flex items-baseline gap-2">
            <HomeLink />
            <DocsLink
              href="/docs"
              className="hidden min-h-11 items-center text-lg text-ink-soft min-[23.5rem]:inline-flex"
            >
              {frame.name}
            </DocsLink>
          </div>
          <div className="ml-auto flex items-center gap-1 sm:gap-3 lg:ml-0 lg:flex-1 lg:justify-between">
            <DocsSearch />
            <div className="flex items-center gap-3">
              <a
                href={SOURCE_URL}
                className="hidden min-h-11 items-center gap-2 px-2 font-[600] hover:underline md:inline-flex"
              >
                <Code2 aria-hidden="true" className="size-4.5" />
                {frame.code}
              </a>
              <ButtonLink
                href="/app/demo"
                prefetch
                size="small"
                className="whitespace-nowrap max-sm:px-3"
              >
                {frame.demo}
              </ButtonLink>
            </div>
          </div>
        </div>
        <div className="shell hidden lg:block">
          <DocsTabs tabs={menu} />
        </div>
        <div className="border-t border-ink/15 lg:hidden">
          <DocsMenu tabs={menu} />
        </div>
      </header>
      <div className="shell lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-12">
        <div className="no-print sticky top-27 hidden h-[calc(100svh-6.75rem)] overflow-y-auto overscroll-contain py-8 pr-1 lg:block">
          <DocsPages tabs={menu} />
        </div>
        {children}
      </div>
    </div>
  );
}
