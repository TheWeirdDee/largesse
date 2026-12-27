import { formatDollars } from "@largesse/core/money";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { copy } from "@/content/copy";
import { biggestBatch, biggestParty, runById, seconds } from "@/lib/evidence";
import { explorerTransaction, shorten } from "@/lib/network";

const { proof } = copy.landing;

/** A few recorded transactions, typed up like a ledger. Every figure comes from the evidence file. */
export function Proof() {
  const [party, batch] = [biggestParty(), biggestBatch()];
  const [recovery, bad] = [runById("recovery"), runById("bad-items")];
  const rows = [
    party && {
      what: proof.rows.party(party.guests),
      note: proof.rows.partyNote(formatDollars(BigInt(party.total)), party.transactions.length),
      took: seconds(party.settleMs),
      hash: party.transactions[0],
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
      hash: recovery.transactions.at(-1)?.hash,
    },
    bad && {
      what: proof.rows.refused,
      note: proof.rows.refusedNote,
      took: null,
      hash: bad.transactions[0]?.hash,
    },
  ].filter((row) => row !== null && row !== undefined);

  return (
    <section className="ground-paper">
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
      </div>
    </section>
  );
}
