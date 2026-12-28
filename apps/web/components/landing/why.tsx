import { formatDollars, parseAmount } from "@largesse/core/money";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { copy } from "@/content/copy";
import { tested, why } from "@/content/landing";
import { biggestParty, runById } from "@/lib/evidence";
import { explorerTransaction, shorten } from "@/lib/network";
import { ButtonLink } from "../button";

const { proof } = copy.landing;

/** The short answer to "why not an ordinary app?", with three transactions to back it. */
export function Why() {
  const [party, mixed, alone] = [biggestParty(), runById("mixed"), runById("long-recovery")];
  const rows = [
    party && {
      what: proof.rows.party(party.guests),
      note: proof.rows.partyNote(formatDollars(BigInt(party.total)), party.transactions.length),
      hash: party.transactions[0],
    },
    mixed && {
      what: tested.rows.mixed,
      note: tested.rows.mixedNote(formatDollars(parseAmount(mixed.total ?? "0"))),
      hash: mixed.transactions.at(-1)?.hash,
    },
    alone && {
      what: proof.rows.recover,
      note: proof.rows.recoverNote,
      hash: alone.transactions[0]?.hash,
    },
  ].filter((row) => row !== null && row !== undefined);

  return (
    <section id="why-stellar" className="ground-light scroll-mt-4">
      <div className="shell grid gap-x-14 gap-y-9 py-12 lg:grid-cols-12 lg:py-20">
        <h2 className="display text-[clamp(2.9rem,11.6vw,5.6rem)] lg:col-span-5">{why.title}</h2>
        <p className="headline max-w-[19em] self-end text-[clamp(1.5rem,4.6vw,2.1rem)] text-brick-deep lg:col-span-7">
          {why.lead}
        </p>
        <div className="lg:col-span-7">
          <dl>
            {why.needs.map(({ need, use }) => (
              <div key={need} className="border-t-2 border-ink/80 py-4 last:border-b-2 lg:py-5">
                <dt className="headline text-[1.6rem] lg:text-[1.9rem]">{need}</dt>
                <dd className="mt-1.5 max-w-xl text-lg">{use}</dd>
              </div>
            ))}
          </dl>
          {/* Older links point to #under-the-hood on this page. */}
          <p
            id="under-the-hood"
            className="mt-6 flex scroll-mt-24 flex-wrap items-center gap-x-7 gap-y-3 lg:mt-8"
          >
            <ButtonLink href="/under-the-hood">{why.more}</ButtonLink>
            <Link href="/evidence" className="link inline-flex min-h-11 items-center font-[640]">
              {proof.all}
            </Link>
          </p>
        </div>
        <div className="ground-paper self-start px-5 py-5 shadow-sheet sm:px-7 lg:col-span-5">
          <h3 className="headline text-[1.6rem]">{why.proof}</h3>
          <ul className="mt-3">
            {rows.map((row) =>
              row.hash ? (
                <li key={row.hash} className="border-t border-ink/40 py-3">
                  <p className="font-[700]">{row.what}</p>
                  <p className="text-ink-soft max-sm:hidden">{row.note}</p>
                  <a
                    href={explorerTransaction(row.hash)}
                    target="_blank"
                    rel="noreferrer"
                    className="typed link inline-flex min-h-11 items-center gap-1.5"
                  >
                    {shorten(row.hash)}
                    <ArrowUpRight aria-hidden="true" className="size-4" />
                    <span className="sr-only">{copy.site.opensNew}</span>
                  </a>
                </li>
              ) : null,
            )}
          </ul>
          <p className="border-t border-ink/40 pt-3">{why.limit}</p>
        </div>
      </div>
    </section>
  );
}
