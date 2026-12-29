import Link from "next/link";
import { copy } from "@/content/copy";
import { SOURCE_URL } from "@/lib/network";
import { Wordmark } from "./brand";

const { footer, nav } = copy.site;
const sides = [
  {
    title: footer.guests,
    links: [
      { href: "/#join", label: nav.join },
      { href: "/recover", label: footer.recover },
    ],
  },
  {
    title: footer.hosts,
    links: [
      { href: "/host", label: nav.host },
      { href: "/demo", label: nav.demo },
    ],
  },
  {
    title: footer.notes,
    links: [
      { href: "/docs", label: nav.docs },
      { href: "/how", label: nav.how },
      { href: "/#why-stellar", label: nav.why },
      { href: "/under-the-hood", label: footer.hood },
      { href: "/under-the-hood#business", label: footer.business },
      { href: "/evidence", label: nav.evidence },
      { href: "/credits", label: footer.credits },
      { href: SOURCE_URL, label: footer.source },
    ],
  },
];

/** The last line of a page somebody came to read. The whole sleeve is on the front page only. */
export function PageFooter() {
  return (
    <footer className="no-print ground-dark">
      <div className="shell flex flex-col gap-x-8 gap-y-1 py-4 lg:flex-row lg:items-center lg:justify-between">
        <p className="small-print text-sage-light">{footer.network}</p>
        <nav aria-label={footer.more} className="-mx-2 flex flex-wrap">
          {[
            { href: "/docs", label: nav.docs },
            { href: "/evidence", label: nav.evidence },
            { href: "/credits", label: footer.credits },
            { href: SOURCE_URL, label: footer.source },
          ].map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              className="inline-flex min-h-11 items-center px-2 text-[0.95rem] underline-offset-4 hover:underline"
            >
              {label}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}

/** Laid out like the back of a record sleeve. */
export function SiteFooter() {
  return (
    <footer className="no-print ground-dark later">
      <div className="shell grid gap-x-10 gap-y-12 pt-14 pb-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:pt-20">
        <div>
          <Wordmark className="text-[clamp(3.6rem,9vw,7.5rem)] tracking-[-0.055em]" />
          <p className="mt-5 max-w-xs text-lg">{footer.line}</p>
        </div>
        <div className="grid grid-cols-2 gap-x-6 gap-y-9 sm:grid-cols-3 lg:pt-3">
          {sides.map((side) => (
            <nav key={side.title} aria-label={side.title}>
              <h2 className="border-t-2 border-paper/70 pt-2 font-[750]">{side.title}</h2>
              <ul className="mt-1.5">
                {side.links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="inline-flex min-h-11 items-center decoration-2 underline-offset-4 hover:underline"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <p className="small-print max-w-2xl text-sage-light lg:col-span-2">{footer.network}</p>
      </div>
    </footer>
  );
}
