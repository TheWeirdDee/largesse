import { formatDollars, parseAmount } from "@largesse/core/money";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { copy } from "@/content/copy";
import { tested } from "@/content/landing";
import { biggestBatch, biggestParty, runById, seconds, suitesIn } from "@/lib/evidence";
import { explorerTransaction, SOURCE_URL, shorten } from "@/lib/network";

const { proof } = copy.landing;

/** A few recorded transactions, typed up like a ledger. Every figure comes from the evidence file. */
export function Proof() {
  const [party, batch] = [biggestParty(), biggestBatch()];
  const [mixed, recovery, bad] = [runById("mixed"), runById("long-recovery"), runById("bad-items")];
  const rows = [
    party && {
      what: proof.rows.party(party.guests),
      note: proof.rows.partyNote(formatDollars(BigInt(party.total)), party.transactions.length),
      took: seconds(party.settleMs),
      hash: party.transactions[0],
    },
    mixed && {
      what: tested.rows.mixed,
      note: tested.rows.mixedNote(formatDollars(parseAmount(mixed.total ?? "0"))),
      took: null,
      hash: mixed.transactions.at(-1)?.hash,
    },
    batch && {
      what: proof.rows.batch(batch.guests),
      note: proof.rows.batchNote,
      took: batch.seconds,
      hash: batch.hash,
    },
    recovery && {
      what: proof.rows.recover,
      note: proof.rows.recoverNote,
      took: null,
      hash: recovery.transactions[0]?.hash,
    },
    bad && {
      what: proof.rows.refused,
      note: proof.rows.refusedNote,
      took: null,
      hash: bad.transactions[0]?.hash,
    },
  ].filter((row) => row !== null && row !== undefined);

  return (
    <section id="tests" className="ground-paper scroll-mt-4">
      <div className="shell grid gap-x-14 gap-y-10 py-16 lg:grid-cols-12 lg:py-28">
        <div className="lg:col-span-4">
          <h2 className="headline text-[clamp(2.4rem,8vw,4.4rem)]">{proof.title}</h2>
          <p className="mt-5 max-w-sm text-lg">{proof.text}</p>
          <Link href="/evidence" className="link mt-5 inline-flex min-h-11 items-center font-[640]">
            {proof.all}
          </Link>
        </div>
        <ul className="lg:col-span-8">
          {rows.map((row) =>
            row.hash ? (
              <li key={row.hash} className="border-t-2 border-ink/80 last:border-b-2">
                <a
                  href={explorerTransaction(row.hash)}
                  target="_blank"
                  rel="noreferrer"
                  className="group grid gap-x-6 gap-y-1 py-5 transition-colors hover:bg-ink/6 sm:grid-cols-[minmax(0,1fr)_auto] lg:px-2"
                >
                  <span className="headline text-[1.6rem] lg:text-[2.1rem]">{row.what}</span>
                  {row.took ? (
                    <span className="figures self-center text-[2rem] lg:text-[2.6rem]">
                      {proof.took(row.took)}
                    </span>
                  ) : null}
                  <span className="col-start-1">{row.note}</span>
                  <span className="typed inline-flex h-8 items-center [contain-intrinsic-size:auto_12rem] [content-visibility:auto] gap-1.5 self-end text-[1.0625rem] underline underline-offset-4">
                    {shorten(row.hash)}
                    <ArrowUpRight
                      aria-hidden="true"
                      className="size-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                    />
                    <span className="sr-only">{copy.site.opensNew}</span>
                  </span>
                </a>
              </li>
            ) : null,
          )}
        </ul>
        <Tested />
      </div>
    </section>
  );
}

const places = ["code", "simulated", "deployed"] as const;

/** How much was tried where. Kept apart, because a pretend ledger and a real phone aren't the same. */
function Tested() {
  const links = [
    { href: `/app/r/${tested.register}`, label: tested.more.register },
    { href: `${SOURCE_URL}/blob/main/docs/verification.md`, label: tested.more.check },
    { href: SOURCE_URL, label: tested.more.source },
  ];
  return (
    <div className="lg:col-span-12 lg:mt-8">
      <h3 className="headline text-[clamp(1.75rem,5vw,2.5rem)]">{tested.title}</h3>
      <p className="mt-2 text-lg">{tested.text}</p>
      <dl className="mt-6 grid gap-x-10 gap-y-7 sm:grid-cols-2 lg:grid-cols-4">
        {places.map((where) => (
          <div key={where} className="border-t-2 border-ink pt-4">
            <dt className="font-[680]">{tested.where[where].title}</dt>
            <dd>
              <span className="figures my-2 block text-[2.4rem]">
                {tested.tests(suitesIn(where).reduce((sum, { tests }) => sum + tests, 0))}
              </span>
              {tested.where[where].text}
            </dd>
          </div>
        ))}
        <div className="border-t-2 border-brick pt-4">
          <dt className="font-[680]">{tested.phones}</dt>
          <dd>
            <span className="figures my-2 block text-[2.4rem]">{tested.few}</span>
            {tested.phonesText}
          </dd>
        </div>
      </dl>
      <p className="mt-6 flex flex-wrap gap-x-8">
        {links.map(({ href, label }) => (
          <Link
            key={href}
            href={href}
            className="link inline-flex min-h-11 items-center font-[640]"
          >
            {label}
          </Link>
        ))}
      </p>
    </div>
  );
}
