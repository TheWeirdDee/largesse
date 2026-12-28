import { ArrowUpRight } from "lucide-react";
import { copy } from "@/content/copy";
import { stellar } from "@/content/landing";
import { biggestParty, runById } from "@/lib/evidence";
import { explorerTransaction } from "@/lib/network";

/** The recorded transaction that shows each claim. "party" is the one with the most guests. */
const recorded = (run: (typeof stellar.items)[number]["run"]) =>
  run === "party" ? biggestParty()?.transactions[0] : runById(run)?.transactions.at(-1)?.hash;

/** What each part of Stellar does for a party, where that stops, and where to check it. */
export function WhyStellar() {
  return (
    <section id="why-stellar" className="ground-light scroll-mt-4">
      <div className="shell grid gap-x-16 gap-y-10 py-16 lg:grid-cols-12 lg:py-28">
        <div className="self-start lg:sticky lg:top-10 lg:col-span-5">
          <h2 className="display text-[clamp(3.2rem,13vw,7.4rem)]">{stellar.title}</h2>
          <p className="headline mt-7 max-w-[17em] text-[clamp(1.6rem,4.6vw,2.2rem)] text-brick-deep">
            {stellar.lead}
          </p>
          <p className="mt-5 max-w-lg text-lg lg:text-xl">{stellar.text}</p>
        </div>
        <ul className="lg:col-span-7">
          {stellar.items.map((item) => {
            const hash = recorded(item.run);
            const links = [
              { href: item.docs, label: stellar.read },
              { href: item.code, label: stellar.code },
              ...(hash ? [{ href: explorerTransaction(hash), label: stellar.proof }] : []),
            ];
            return (
              <li key={item.title} className="border-t-2 border-ink/80 py-7 last:border-b-2">
                <h3 className="headline text-[clamp(1.75rem,5vw,2.5rem)]">{item.title}</h3>
                <p className="mt-3 max-w-2xl text-lg">{item.text}</p>
                <p className="mt-3 max-w-2xl text-ink-soft">
                  <b className="font-[700] text-ink">{stellar.limit}.</b> {item.limit}
                </p>
                <p className="mt-2 flex flex-wrap gap-x-6">
                  {links.map(({ href, label }) => (
                    <a
                      key={label}
                      href={href}
                      target="_blank"
                      rel="noreferrer"
                      className="link inline-flex min-h-11 items-center gap-1 font-[640]"
                    >
                      {label}
                      <span className="sr-only">
                        , {item.title}, {copy.site.opensNew}
                      </span>
                      <ArrowUpRight aria-hidden="true" className="size-4" />
                    </a>
                  ))}
                </p>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
