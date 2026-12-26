"use client";

import { formatDollars } from "@largesse/core/money";
import type { WireParty } from "@largesse/core/wire";
import { ArrowUpRight, Check, LoaderCircle, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { copy } from "@/content/copy";
import { longDate } from "@/lib/dates";
import { explorerAccount, explorerContract, explorerTransaction, shorten } from "@/lib/network";
import { registerCsv } from "@/lib/party/csv";
import { useRoom } from "@/lib/party/hooks";
import { type Guest, isLive, type Party } from "@/lib/party/types";
import { publicName, totalSprayed } from "@/lib/party/views";
import { Button, ButtonLink } from "../button";
import { CopyButton } from "../copy-button";
import { Message } from "../page-shell";
import { ReloadButton } from "../reload-button";
import styles from "./register.module.css";

const words = copy.register;

export function Register({ code, first }: { code: string; first: WireParty | null }) {
  const { state } = useRoom(code, null, first);
  if (state.kind === "loading") return <Message title={copy.site.loading} />;
  if (state.kind === "unreachable") {
    return (
      <Message title={copy.site.unreachable} hint={copy.site.unreachableHint}>
        <ReloadButton />
        <ButtonLink href="/recover" tone="line">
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
  const paid = party.settlement?.paid ?? 0n;
  const settled = party.status === "settled";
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
          </div>
          <div className="no-print flex flex-wrap gap-3">
            <Button
              tone="line"
              size="small"
              onClick={() => download(party.code, registerCsv(guests))}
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
          <Sum name={words.confirmed} amount={settled || paid > 0n ? formatDollars(paid) : null} />
        </dl>
        {settled ? null : (
          <p role="status" className="mt-4 flex items-center gap-2.5 text-lg font-[640]">
            {party.status === "settling" ? (
              <LoaderCircle aria-hidden="true" className="size-5 animate-spin" />
            ) : (
              <TriangleAlert aria-hidden="true" className="size-5 text-bad" />
            )}
            {party.status === "settling"
              ? copy.hall.finalizingText
              : party.settlement?.held
                ? copy.console.held(party.celebrantName)
                : copy.console.partial(guests.filter(({ state }) => state !== "closed").length)}
          </p>
        )}

        {guests.length === 0 ? (
          <p className="mt-10 text-xl">{words.empty}</p>
        ) : (
          <table className={`typed ${styles.table}`}>
            <thead>
              <tr>
                <th scope="col">{words.columns.guest}</th>
                <th scope="col">{words.columns.sprayed}</th>
                <th scope="col">{words.columns.paid}</th>
                <th scope="col">{words.columns.returned}</th>
                <th scope="col">{words.columns.check}</th>
                <th scope="col">{words.columns.budget}</th>
              </tr>
            </thead>
            <tbody>
              {guests.map((guest) => (
                <Row key={guest.id} guest={guest} />
              ))}
            </tbody>
          </table>
        )}

        <footer className={styles.foot}>
          <Reference title={words.transactions}>
            {party.settlement?.hashes.length
              ? party.settlement.hashes.map((hash) => (
                  <Id key={hash} value={hash} href={explorerTransaction(hash)} />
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

function Row({ guest }: { guest: Guest }) {
  const { columns } = words;
  const closed = guest.paid !== null && guest.returned !== null;
  const matches = guest.paid === guest.sprayed;
  return (
    <tr>
      <th scope="row">
        {publicName(guest)}
        {guest.place && !guest.hidden ? <span className="font-normal">, {guest.place}</span> : null}
      </th>
      <td data-label={columns.sprayed}>{formatDollars(guest.sprayed)}</td>
      <td data-label={columns.paid}>{closed ? formatDollars(guest.paid ?? 0n) : "…"}</td>
      <td data-label={columns.returned}>{closed ? formatDollars(guest.returned ?? 0n) : "…"}</td>
      <td data-label={columns.check}>
        {closed ? (
          <span className={`inline-flex items-center gap-1 ${matches ? "text-good" : "text-bad"}`}>
            {matches ? (
              <Check aria-hidden="true" className="size-4" strokeWidth={3} />
            ) : (
              <TriangleAlert aria-hidden="true" className="size-4" />
            )}
            {matches ? words.matches : words.differs}
          </span>
        ) : (
          words.pending
        )}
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

function download(code: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `largesse-${code}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}
