"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { copy } from "@/content/copy";
import { Wordmark, WovenTrim } from "./brand";
import { ButtonLink } from "./button";

const links = [
  { href: "/how", label: copy.site.nav.how },
  { href: "/evidence", label: copy.site.nav.evidence },
  { href: "/host", label: copy.site.nav.host },
];

export function SiteHeader() {
  const path = usePathname();
  const [open, setOpen] = useState(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new page closes the menu
  useEffect(() => setOpen(false), [path]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className="no-print relative z-30 bg-night text-ivory">
      <a
        href="#content"
        className="absolute left-4 top-2 z-10 -translate-y-20 rounded-note bg-gold px-4 py-2 font-semibold text-ink focus:translate-y-0"
      >
        {copy.site.skip}
      </a>
      <WovenTrim className="h-2" />
      <div className="shell flex h-16 items-center justify-between gap-6">
        <Wordmark />
        <nav aria-label={copy.site.nav.label} className="hidden items-center gap-1 md:flex">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              aria-current={path === link.href ? "page" : undefined}
              className="rounded-note px-3 py-2.5 font-medium text-mist hover:text-ivory aria-[current=page]:text-gold"
            >
              {link.label}
            </Link>
          ))}
          {path === "/demo" ? null : (
            <ButtonLink href="/demo" tone="gold" className="ml-3 min-h-11 py-2">
              {copy.site.nav.demo}
            </ButtonLink>
          )}
        </nav>
        <button
          type="button"
          aria-expanded={open}
          aria-controls="site-menu"
          onClick={() => setOpen(!open)}
          className="-mr-3 min-h-11 rounded-note px-3 font-semibold md:hidden"
        >
          {open ? copy.site.nav.close : copy.site.nav.menu}
        </button>
      </div>
      <nav
        id="site-menu"
        aria-label={copy.site.nav.label}
        hidden={!open}
        className="absolute inset-x-0 top-full border-t border-ivory/15 bg-night pb-6 shadow-2xl md:hidden"
      >
        <ul className="shell">
          {links.map((link) => (
            <li key={link.href} className="border-b border-ivory/15">
              <Link
                href={link.href}
                aria-current={path === link.href ? "page" : undefined}
                className="block py-4 text-lg font-medium aria-[current=page]:text-gold"
              >
                {link.label}
              </Link>
            </li>
          ))}
          <li className="pt-5">
            <ButtonLink href="/demo" tone="gold" className="w-full">
              {copy.site.nav.demo}
            </ButtonLink>
          </li>
        </ul>
      </nav>
    </header>
  );
}
