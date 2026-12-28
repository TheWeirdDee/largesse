"use client";

import { ChevronRight, Menu, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { frame } from "@/content/docs/frame";
import type { DocsIcon } from "@/lib/docs";
import { Icon } from "./icon";
import { DocsLink } from "./link";

/** Names and addresses only, so the pages themselves stay on the server. */
export interface MenuTab {
  title: string;
  href: string;
  groups: { title: string; pages: { href: string; nav: string; icon: DocsIcon }[] }[];
}

/** Where somebody is. The first tab when the page isn't one of ours. */
function usePlace(tabs: MenuTab[]) {
  const path = usePathname();
  for (const tab of tabs) {
    for (const group of tab.groups) {
      const page = group.pages.find(({ href }) => href === path);
      if (page) return { path, tab, group, page };
    }
  }
  return { path, tab: tabs[0], group: undefined, page: undefined };
}

export function DocsTabs({ tabs, className = "" }: { tabs: MenuTab[]; className?: string }) {
  const { tab: current } = usePlace(tabs);
  return (
    <nav aria-label={frame.sections} className={`flex gap-6 ${className}`}>
      {tabs.map((tab) => (
        <DocsLink
          key={tab.title}
          href={tab.href}
          aria-current={tab === current ? "true" : undefined}
          className="-mb-px inline-flex min-h-11 items-center border-b-3 border-transparent font-[620] text-ink-soft hover:text-ink aria-[current=true]:border-brick aria-[current=true]:text-ink"
        >
          {tab.title}
        </DocsLink>
      ))}
    </nav>
  );
}

export function DocsPages({ tabs }: { tabs: MenuTab[] }) {
  const { path, tab } = usePlace(tabs);
  return (
    <nav aria-label={frame.pages} className="grid gap-7">
      {tab?.groups.map((group) => (
        <div key={group.title}>
          <h2 className="px-3 text-sm font-[750]">{group.title}</h2>
          <ul className="mt-1.5 grid gap-0.5">
            {group.pages.map(({ href, nav, icon }) => (
              <li key={href}>
                <DocsLink
                  href={href}
                  aria-current={href === path ? "page" : undefined}
                  className="flex min-h-10 items-center gap-3 rounded-slip px-3 text-ink-soft hover:bg-ink/6 hover:text-ink aria-[current=page]:bg-brick/12 aria-[current=page]:font-[680] aria-[current=page]:text-brick-deep"
                >
                  <Icon name={icon} className="size-4.5 shrink-0" />
                  {nav}
                </DocsLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

/** On a small screen the pages wait behind a line that says where you are. */
export function DocsMenu({ tabs }: { tabs: MenuTab[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { path, group, page } = usePlace(tabs);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new page closes the menu
  useEffect(() => dialog.current?.close(), [path]);

  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className="shell flex min-h-12 items-center gap-2.5 text-left lg:hidden"
      >
        <Menu aria-hidden="true" className="size-5 shrink-0" />
        <span className="sr-only">{frame.menu}</span>
        {group && page ? (
          <>
            <span className="shrink-0 text-ink-soft">{group.title}</span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-ink-soft" />
            <span className="truncate font-[680]">{page.nav}</span>
          </>
        ) : (
          <span className="font-[680]">{frame.name}</span>
        )}
      </button>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: Escape already closes a dialog */}
      <dialog
        ref={dialog}
        aria-label={frame.pages}
        className="ground-light m-0 h-dvh max-h-none w-[min(21rem,88vw)] max-w-none overflow-y-auto overscroll-contain backdrop:bg-olive-dark/60 lg:hidden"
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
      >
        <div className="p-4 pb-10">
          <div className="mb-5 flex items-center justify-between border-b border-ink/20 pl-3">
            <DocsTabs tabs={tabs} />
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              className="grid size-12 place-items-center"
            >
              <X aria-hidden="true" />
              <span className="sr-only">{frame.close}</span>
            </button>
          </div>
          <DocsPages tabs={tabs} />
        </div>
      </dialog>
    </>
  );
}
