"use client";

import { formatDollars } from "@largesse/core/money";
import type { WireParty } from "@largesse/core/wire";
import { ArrowUpRight, Check, Hourglass, LoaderCircle, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { copy } from "@/content/copy";
import { longDate } from "@/lib/dates";
import { download } from "@/lib/download";
import { explorerAccount, explorerContract, explorerTransaction, shorten } from "@/lib/network";
import { booksOf, checkOf, isBalanced, payoutWaits } from "@/lib/party/books";
import { registerCsv } from "@/lib/party/csv";
import { useRoom } from "@/lib/party/hooks";
import { type Guest, isLive, type Party } from "@/lib/party/types";
import { looseEndLines, publicName, shortfallLine, totalSprayed } from "@/lib/party/views";
import { Button, ButtonLink } from "../button";
import { CopyButton } from "../copy-button";
import { HorizonLink } from "../horizon-link";
import { Message } from "../page-shell";
import { ReloadButton } from "../reload-button";
import { TestnetMark } from "../testnet-mark";
import styles from "./register.module.css";

const words = copy.register;

export function Register({ code, first }: { code: string; first: WireParty | null }) {
  const { state } = useRoom(code, null, first);
  if (state.kind === "loading") return <Message title={copy.site.loading} />;
  if (state.kind === "unreachable") {
    return (
      <Message title={copy.site.unreachable} hint={copy.site.unreachableHint}>
        <ReloadButton />
        <ButtonLink href="/app/recover" tone="line">
          {copy.site.footer.recover}
        </ButtonLink>
      </Message>
    );
  }
  if (state.kind === "missing") {
    return (
      <Message title={words.notFound} hint={copy.guest.notFoundHint}>
        <ButtonLink href="/">{copy.site.goHome}</ButtonLink>
      </Message>
    );
  }
  if (isLive(state.party)) {
    return (
      <Message title={words.notSettled}>
        <ButtonLink href={`/hall/${code}`}>{words.toHall}</ButtonLink>
      </Message>
    );
  }
  return <Book party={state.party} />;
}

function Book({ party }: { party: Party }) {
  const guests = party.guests.toSorted((a, b) =>
    a.sprayed === b.sprayed ? 0 : a.sprayed > b.sprayed ? -1 : 1,
  );
  const received = party.settlement?.received ?? 0n;
  const settled = party.status === "settled";
  const waits = payoutWaits(party);
  const short = shortfallLine(party);
  return (
    <div className={styles.page}>
      <article className={`${styles.sheet} ground-light`}>
        <header className={styles.head}>
          <div className="min-w-0">
            <p className="typed text-xl">{words.title}</p>
            <h1 className="display mt-2 text-[clamp(2.6rem,9vw,5.4rem)] [overflow-wrap:anywhere]">
              {party.name}
            </h1>
            <p className="mt-3 text-lg">
              {words.forWhom(party.celebrantName)}. {words.host(party.hostName)}
              {party.date ? `, ${longDate(party.date)}` : ""}.
            </p>
            <TestnetMark className="mt-4" />
          </div>
          <div className="no-print flex flex-wrap gap-3">
            <Button
              tone="line"
              size="small"
              onClick={() =>
                download(`largesse-${party.code}.csv`, "text/csv", registerCsv(party, guests))
              }
            >
              {words.exportCsv}
            </Button>
            <Button tone="line" size="small" onClick={() => window.print()}>
              {words.print}
            </Button>
          </div>
        </header>

        <dl className={styles.sums}>
          <Sum name={words.accepted} amount={formatDollars(totalSprayed(party))} />
          <Sum
            name={words.received}
            amount={settled || received > 0n ? formatDollars(received) : null}
          />
        </dl>
        {settled ? null : (
          <div role="status" className="mt-5 max-w-3xl space-y-2.5 text-lg font-[640]">
            {party.status === "settling" ? (
              <p className="flex items-center gap-2.5">
                <LoaderCircle aria-hidden="true" className="size-5 animate-spin" />
                {copy.hall.finalizingText}
              </p>
            ) : (
              looseEndLines(party).map((line) => (
                <p key={line} className="flex gap-2.5">
                  <Hourglass aria-hidden="true" className="mt-1 size-5 shrink-0 text-wait" />
                  {line}
                </p>
              ))
            )}
          </div>
        )}

        {short ? (
          <p className="mt-5 flex max-w-3xl gap-2.5 text-lg font-[640]">
            <TriangleAlert aria-hidden="true" className="mt-1 size-5 shrink-0 text-bad" />
            {short}
          </p>
        ) : null}

        {guests.length === 0 ? (
          <p className="mt-10 text-xl">{words.empty}</p>
        ) : (
          <table className={`typed ${styles.table}`}>
            <thead>
              <tr>
                <th scope="col">{words.columns.guest}</th>
                <th scope="col">{words.columns.deposit}</th>
                <th scope="col">{words.columns.sprayed}</th>
                <th scope="col">{words.columns.paid}</th>
                <th scope="col">{words.columns.returned}</th>
                <th scope="col">{words.columns.check}</th>
                <th scope="col">{words.columns.budget}</th>
              </tr>
            </thead>
            <tbody>
              {guests.map((guest) => (
                <Row key={guest.id} guest={guest} waits={waits} demo={party.demo} />
              ))}
            </tbody>
          </table>
        )}
        {guests.length === 0 || party.status === "settling" ? null : <Books party={party} />}

        <footer className={styles.foot}>
          <Reference title={words.transactions}>
            {party.settlement?.hashes.length
              ? party.settlement.hashes.map((hash) => (
                  <div key={hash} className="flex flex-wrap items-center gap-x-4">
                    <Id value={hash} href={explorerTransaction(hash)} />
                    <HorizonLink hash={hash} className="no-print" />
                  </div>
                ))
              : words.noSettlement}
          </Reference>
          <Reference title={words.contract}>
            <Id value={party.contract} href={explorerContract(party.contract)} />
          </Reference>
          <Reference title={words.celebrant}>
            <Id value={party.celebrantAddress} href={explorerAccount(party.celebrantAddress)} />
          </Reference>
          <p className="small-print max-w-md">{words.names}</p>
        </footer>
      </article>
    </div>
  );
}

const Sum = ({ name, amount }: { name: string; amount: string | null }) => (
  <div>
    <dt className="text-lg font-[640]">{name}</dt>
    <dd className="figures mt-1 text-[clamp(3.4rem,13vw,7rem)]">
      {amount ?? <span className="headline text-3xl">{words.pending}</span>}
    </dd>
  </div>
);

/** The whole deposit, followed to where it is now. */
function Books({ party }: { party: Party }) {
  const books = booksOf(party);
  const balanced = isBalanced(books);
  const lines = words.books;
  return (
    <section className={styles.books}>
      <h2 className="headline text-2xl">{lines.title}</h2>
      <dl className="typed mt-3">
        <Entry name={lines.deposited} amount={books.deposited} />
        <Entry name={lines.paid} amount={books.paid} part />
        <Entry name={lines.returned} amount={books.returned} part />
        <Entry name={lines.remaining} amount={books.remaining} part />
        <Entry name={lines.received(party.celebrantName)} amount={books.received} />
        {books.held > 0n ? <Entry name={lines.held} amount={books.held} /> : null}
      </dl>
      <p className="mt-3 flex gap-2 font-[640]">
        {balanced ? (
          <Check aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-good" strokeWidth={3} />
        ) : (
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-bad" />
        )}
        {balanced ? lines.balanced : lines.unbalanced}
      </p>
      <p className="small-print mt-2">{words.checkHint}</p>
    </section>
  );
}

const Entry = ({ name, amount, part }: { name: string; amount: bigint; part?: boolean }) => (
  <div data-part={part}>
    <dt>{name}</dt>
    <dd>{formatDollars(amount)}</dd>
  </div>
);

const checks = {
  matches: { icon: Check, tone: "text-good" },
  differs: { icon: TriangleAlert, tone: "text-bad" },
  payout: { icon: Hourglass, tone: "text-wait" },
  refund: { icon: Hourglass, tone: "text-wait" },
  pending: { icon: null, tone: "" },
} as const;

function Row({ guest, waits, demo }: { guest: Guest; waits: boolean; demo: boolean }) {
  const { columns } = words;
  const check = checkOf(guest, waits);
  const { icon: Icon, tone } = checks[check];
  const amount = (units: bigint | null) => (units === null ? "…" : formatDollars(units));
  return (
    <tr>
      <th scope="row">
        {publicName(guest)}
        {guest.place && !guest.hidden ? <span className="font-normal">, {guest.place}</span> : null}
      </th>
      <td data-label={columns.deposit}>{formatDollars(guest.deposit)}</td>
      <td data-label={columns.sprayed}>{formatDollars(guest.sprayed)}</td>
      <td data-label={columns.paid}>{amount(guest.paid)}</td>
      <td data-label={columns.returned}>{amount(guest.returned)}</td>
      <td data-label={columns.check}>
        <span className={`inline-flex items-center gap-1 ${tone}`}>
          {Icon ? <Icon aria-hidden="true" className="size-4 shrink-0" strokeWidth={2.6} /> : null}
          {words[check]}
          {check === "refund" ? `, ${amount(guest.remaining)}` : null}
        </span>
        {check === "refund" && !demo ? (
          <a
            href={`/app/recover?budget=${guest.channel}`}
            className="link no-print flex min-h-11 items-center md:min-h-8"
          >
            {words.takeBack}
          </a>
        ) : null}
      </td>
      <td data-label={columns.budget}>
        <a
          href={explorerContract(guest.channel)}
          target="_blank"
          rel="noreferrer"
          className="link inline-flex min-h-11 items-center md:min-h-0"
        >
          {shorten(guest.channel, 5)}
          <span className="sr-only">{copy.site.opensNew}</span>
        </a>
      </td>
    </tr>
  );
}

const Reference = ({ title, children }: { title: string; children: ReactNode }) => (
  <div>
    <h2 className="font-[660]">{title}</h2>
    <div className="typed mt-1">{children}</div>
  </div>
);

/** A long id that can be opened in the explorer, copied, or read in full on paper. */
function Id({ value, href }: { value: string; href: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3">
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        className="link inline-flex min-h-11 items-center gap-1.5"
      >
        <span className="print:hidden">{shorten(value, 8)}</span>
        <span className="hidden break-all print:inline">{value}</span>
        <ArrowUpRight aria-hidden="true" className="no-print size-4" />
        <span className="sr-only">{copy.site.opensNew}</span>
      </a>
      <CopyButton
        tone="bare"
        size="small"
        className="no-print -ml-4 font-sans !text-base"
        label={copy.site.copyValue("")}
        text={() => value}
      />
    </div>
  );
}
