"use client";

import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { copy } from "@/content/copy";
import { HomeLink } from "./brand";
import { ButtonLink } from "./button";

const { nav } = copy.site;
const links: { href: string; label: string; brief?: string }[] = [
  { href: "/how", label: nav.how },
  // The front page has it anyway, so it goes first when there is little room.
  { href: "/#why-stellar", label: nav.why, brief: "md:hidden lg:inline-flex" },
  { href: "/docs", label: nav.docs },
  { href: "/app", label: nav.join },
  { href: "/app/host", label: nav.host },
];

export function SiteHeader() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new page closes the menu
  useEffect(() => setOpen(false), [path]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      opener.current?.focus();
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <header className="no-print ground-olive relative z-40">
      <a
        href="#content"
        className="absolute top-2 left-4 z-50 -translate-y-24 bg-paper px-4 py-2 font-[650] text-ink focus:translate-y-0"
      >
        {copy.site.skip}
      </a>
      <div className="shell relative z-10 flex h-18 items-center justify-between gap-6">
        <HomeLink />
        <nav aria-label={nav.label} className="hidden items-center gap-1 md:flex">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              prefetch
              aria-current={path === link.href ? "page" : undefined}
              className={`min-h-11 items-center whitespace-nowrap px-1.5 font-[600] lg:px-3.5 decoration-2 underline-offset-[0.4em] hover:underline aria-[current=page]:underline ${link.brief ?? "inline-flex"}`}
            >
              {link.label}
            </Link>
          ))}
          <ButtonLink
            href="/app/demo"
            prefetch
            tone="cream"
            size="small"
            aria-current={path === "/app/demo" ? "page" : undefined}
            className="ml-3 whitespace-nowrap"
          >
            {nav.demo}
          </ButtonLink>
        </nav>
        <button
          ref={opener}
          type="button"
          aria-expanded={open}
          aria-controls="site-menu"
          onClick={() => setOpen(!open)}
          className="-mr-2 inline-flex min-h-12 items-center gap-2 px-2 font-[650] md:hidden"
        >
          {open ? nav.close : nav.menu}
          {open ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
        </button>
      </div>
      <nav
        id="site-menu"
        aria-label={nav.label}
        hidden={!open}
        className="ground-olive fixed inset-0 overflow-y-auto pt-22 pb-8 md:hidden"
      >
        <ul className="shell">
          {[...links, { href: "/app/demo", label: nav.demo }].map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                prefetch
                onClick={() => setOpen(false)}
                aria-current={path === link.href ? "page" : undefined}
                className="display block py-3 text-[clamp(2.6rem,13vw,4rem)] aria-[current=page]:text-sage"
              >
                {link.label}
              </Link>
            </li>
          ))}
          <li>
            <Link
              href="/evidence"
              onClick={() => setOpen(false)}
              className="mt-5 inline-flex min-h-12 items-center text-xl font-[600] underline underline-offset-4"
            >
              {nav.evidence}
            </Link>
          </li>
        </ul>
      </nav>
    </header>
  );
}
