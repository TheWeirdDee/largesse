"use client";

import { BookOpen, House, PartyPopper, Play, Undo2 } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { copy } from "@/content/copy";
import { HomeLink } from "./brand";
import { TestnetMark } from "./testnet-mark";

const words = copy.site.app;
const places = [
  { href: "/app", label: words.home, icon: House },
  { href: "/app/demo", label: words.demo, icon: Play },
  { href: "/app/host", label: words.host, icon: PartyPopper },
  { href: "/app/recover", label: words.recover, icon: Undo2 },
  { href: "/docs", label: words.help, icon: BookOpen },
];

/** Marks the place somebody is in, and the pages below it. Everything is below the first one. */
const isAt = (path: string, href: string) =>
  path === href || (href !== "/app" && path.startsWith(`${href}/`));

/** The bar over everything somebody uses, as opposed to reads. */
export function AppBar() {
  const path = usePathname();
  return (
    <header className="no-print ground-olive relative z-40 border-b border-paper/20">
      <a
        href="#content"
        className="absolute top-2 left-4 z-50 -translate-y-24 bg-paper px-4 py-2 font-[650] text-ink focus:translate-y-0"
      >
        {copy.site.skip}
      </a>
      <div className="shell flex h-[calc(4rem-1px)] items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <HomeLink />
          <TestnetMark brief />
        </div>
        <nav aria-label={words.label} className="hidden items-center gap-1 md:flex">
          {places.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              prefetch
              aria-current={isAt(path, href) ? "page" : undefined}
              className="inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-slip px-2.5 font-[620] hover:bg-paper/10 aria-[current=page]:bg-paper aria-[current=page]:text-ink lg:px-3.5"
            >
              <Icon aria-hidden="true" className="size-4.5" />
              {label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}

/** On a phone the same places are tabs under the thumb. */
function Tabs() {
  const path = usePathname();
  return (
    <nav
      data-tabs
      aria-label={words.label}
      className="no-print ground-olive sticky bottom-0 z-40 border-t border-paper/20 pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="grid grid-cols-5">
        {places.map(({ href, label, icon: Icon }) => (
          <li key={href}>
            <Link
              href={href}
              prefetch
              aria-current={isAt(path, href) ? "page" : undefined}
              className="flex min-h-15 flex-col items-center justify-center gap-1 border-t-3 border-transparent text-[0.8125rem] font-[620] leading-none text-sage-light aria-[current=page]:border-paper aria-[current=page]:text-paper"
            >
              <Icon aria-hidden="true" className="size-5" />
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * Holds everything under /app, where somebody does something: no footer, and the way to every other
 * tool in reach. While a party is going on the tabs are left out, so that no thumb leaves it by
 * mistake.
 */
export function AppShell({ children, busy = false }: { children: ReactNode; busy?: boolean }) {
  return (
    <div className="flex min-h-svh flex-col">
      <AppBar />
      <main id="content" className="ground-paper flex-1">
        {children}
      </main>
      {busy ? null : <Tabs />}
    </div>
  );
}
