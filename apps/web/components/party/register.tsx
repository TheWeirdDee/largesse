"use client";

import { formatDollars } from "@largesse/core/money";
import { copy } from "@/content/copy";
import { explorerContract, explorerTransaction, shorten } from "@/lib/network";
import { isPreview } from "@/lib/party/client";
import { registerCsv } from "@/lib/party/csv";
import { publicName } from "@/lib/party/hall-view";
import { totalSprayed } from "@/lib/party/totals";
import type { Guest, Party } from "@/lib/party/types";
import { useRoom } from "@/lib/party/use-party";
import { Button, ButtonLink } from "../button";
import { Message } from "../page-shell";
import { ReloadButton } from "../reload-button";
import { TransactionLinks } from "../transaction-link";

const words = copy.register;

export function Register({ code }: { code: string }) {
  const { state } = useRoom(code);
  if (state.kind === "loading") return <Message title={copy.site.loading} />;
  if (state.kind === "unreachable") {
    return (
      <Message title={copy.site.unreachable}>
        <ReloadButton />
      </Message>
    );
  }
  if (state.kind === "missing") {
    return (
      <Message title={words.notFound}>
        <ButtonLink href="/">{copy.site.goHome}</ButtonLink>
      </Message>
    );
  }
  const { party } = state;
  if (party.status === "open" || party.status === "paused") {
    return (
      <Message title={words.notSettled}>
        <ButtonLink href={`/hall/${party.code}`}>{words.toHall}</ButtonLink>
      </Message>
    );
  }
  return <Book party={party} />;
}

function Book({ party }: { party: Party }) {
  const guests = party.guests.toSorted((a, b) =>
    a.sprayed === b.sprayed ? 0 : a.sprayed > b.sprayed ? -1 : 1,
  );
  const verified = guests.length > 0 && guests.every((guest) => guest.verified);
  const { columns } = words;

  return (
    <div className="shell py-10 lg:py-14">
      <div className="flex flex-wrap items-end justify-between gap-6 border-b-2 border-ink pb-6">
        <div>
          <p className="font-semibold text-coral">{words.title}</p>
          <h1 className="font-display text-4xl leading-tight [overflow-wrap:anywhere] sm:text-5xl">
            {party.name}
          </h1>
          <p className="mt-1 text-lg">{words.forWhom(party.celebrantName)}</p>
        </div>
        <div className="sm:text-right">
          <p className="font-display text-5xl leading-none sm:text-6xl">
            {formatDollars(totalSprayed(party))}
          </p>
          <p className="mt-2 text-lg">
            {words.total}, {words.guests(guests.length)}
          </p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
        <div className="text-quiet">
          <p>{verified ? words.fromChain : isPreview ? words.fromPreview : words.fromRelay}</p>
          <TransactionLinks hashes={party.settlement?.hashes ?? []} />
          {party.status === "settling" ? (
            <p role="status" className="font-semibold text-coral-deep">
              {words.partial}
            </p>
          ) : null}
        </div>
        <div className="no-print flex gap-3">
          <Button tone="outline" onClick={() => download(party.code, registerCsv(guests))}>
            {words.exportCsv}
          </Button>
          <Button tone="outline" onClick={() => window.print()}>
            {words.print}
          </Button>
        </div>
      </div>

      {guests.length === 0 ? (
        <p className="mt-10 text-xl font-semibold">{words.empty}</p>
      ) : (
        <table className="mt-8 block w-full text-left text-lg md:table print:table">
          <thead className="hidden md:table-header-group print:table-header-group">
            <tr className="border-b-2 border-ink text-base [&>th]:py-2 [&>th]:pr-6 [&>th]:font-semibold">
              <th scope="col">{columns.rank}</th>
              <th scope="col">{columns.guest}</th>
              <th scope="col">{columns.place}</th>
              <th scope="col" className="text-right">
                {columns.sprayed}
              </th>
              <th scope="col" className="text-right">
                {columns.returned}
              </th>
              <th scope="col" className="pl-4">
                {columns.channel}
              </th>
              <th scope="col">{columns.settlement}</th>
            </tr>
          </thead>
          <tbody className="block md:table-row-group print:table-row-group">
            {guests.map((guest, i) => (
              <Row key={guest.id} guest={guest} rank={i + 1} />
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function Row({ guest, rank }: { guest: Guest; rank: number }) {
  const { columns } = words;
  const small = "block text-sm text-quiet md:hidden print:hidden";
  return (
    <tr className="grid grid-cols-[2.5rem_minmax(0,1fr)_minmax(0,1fr)] gap-y-2 border-b border-rule py-4 md:table-row md:[&>td]:py-3 md:[&>td]:pr-6 print:table-row print:[&>td]:py-1">
      <td className="font-display text-xl text-coral">{rank}</td>
      <td className="col-span-2 font-semibold [overflow-wrap:anywhere]">
        {publicName(guest)}
        {guest.place && !guest.hidden ? (
          <span className="font-normal text-quiet md:hidden print:hidden"> {guest.place}</span>
        ) : null}
        {guest.verified ? (
          <span className="block text-sm font-medium text-fern">{words.verified}</span>
        ) : null}
      </td>
      <td className="hidden md:table-cell print:table-cell">{guest.hidden ? "" : guest.place}</td>
      <td className="col-start-2 font-semibold md:text-right">
        <span className={small}>{columns.sprayed}</span>
        {formatDollars(guest.sprayed)}
      </td>
      <td className="md:text-right">
        <span className={small}>{columns.returned}</span>
        {guest.returned === null ? words.pending : formatDollars(guest.returned)}
      </td>
      <td className="col-start-2 md:pl-4">
        <span className={small}>{columns.channel}</span>
        {guest.channelId ? (
          <a
            href={explorerContract(guest.channelId)}
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-4"
          >
            {shorten(guest.channelId, 4)}
          </a>
        ) : (
          words.pending
        )}
      </td>
      <td>
        <span className={small}>{columns.settlement}</span>
        {guest.settlementHash ? (
          <a
            href={explorerTransaction(guest.settlementHash)}
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-4"
          >
            {shorten(guest.settlementHash, 4)}
          </a>
        ) : (
          words.pending
        )}
      </td>
    </tr>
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
