import { formatDollars } from "@largesse/core/money";
import { ArrowUpRight, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { copy } from "@/content/copy";
import { explorerTransaction, shorten } from "@/lib/network";
import { relay } from "@/lib/party/relay";
import { hostTokens } from "@/lib/party/slips";
import type { Party } from "@/lib/party/types";
import { looseEndLines, settledCount } from "@/lib/party/views";
import { Button, ButtonLink } from "../button";
import { HorizonLink } from "../horizon-link";

const words = copy.demo;

/** What came of the party: every line is read from the settlement, and only once it's confirmed. */
export function Outcome({ party, onAgain }: { party: Party; onAgain: () => void }) {
  const [busy, setBusy] = useState(false);
  const { settlement, status, guests } = party;
  const done = settledCount(party);
  const retry = () => {
    setBusy(true);
    relay
      .act(party.code, hostTokens.find(party.code) ?? "", "retry")
      .catch((error: unknown) => console.warn(error))
      .finally(() => setBusy(false));
  };

  if (status === "settling") {
    return (
      <div role="status" className="ground-paper flex h-full flex-col justify-center gap-6 p-7">
        <LoaderCircle aria-hidden="true" className="size-12 animate-spin" />
        <p className="headline text-4xl">
          {done > 0 ? copy.console.settling(done, guests.length) : copy.console.settlingFirst}
        </p>
      </div>
    );
  }
  return (
    <div className="ground-paper flex h-full flex-col justify-center overflow-y-auto p-6">
      <h2 className="headline text-4xl">
        {status === "settled" ? words.settledTitle : copy.console.status.partial}
      </h2>
      <p role="status" className="mt-3 text-lg">
        {status === "settled"
          ? words.settled(formatDollars(settlement?.received ?? 0n), settlement?.hashes.length ?? 0)
          : looseEndLines(party).join(" ")}
      </p>
      <dl className="mt-5 border-b border-ink/35">
        {guests.map((guest) => (
          <div
            key={guest.id}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 border-t border-ink/35 py-3"
          >
            <dt className="truncate text-lg font-[680]">{guest.name}</dt>
            <dd className="figures text-3xl">{formatDollars(guest.paid ?? guest.sprayed)}</dd>
            {guest.returned === null ? null : (
              <dd className="col-span-2">{words.returned(formatDollars(guest.returned))}</dd>
            )}
            {guest.remaining ? (
              <dd className="col-span-2">{words.remaining(formatDollars(guest.remaining))}</dd>
            ) : null}
          </div>
        ))}
      </dl>
      <ul className="typed mt-3">
        {settlement?.hashes.map((hash) => (
          <li key={hash} className="flex flex-wrap items-center gap-x-4">
            <a
              href={explorerTransaction(hash)}
              target="_blank"
              rel="noreferrer"
              className="link inline-flex min-h-11 items-center gap-1.5"
            >
              {shorten(hash, 8)}
              <ArrowUpRight aria-hidden="true" className="size-4" />
              <span className="sr-only">{copy.site.opensNew}</span>
            </a>
            <HorizonLink hash={hash} />
          </li>
        ))}
      </ul>
      <div className="mt-4 grid gap-3">
        {status === "partial" ? (
          <Button disabled={busy} onClick={retry}>
            {copy.console.retry}
          </Button>
        ) : null}
        <ButtonLink href={`/app/r/${party.code}`} tone={status === "partial" ? "line" : "ink"}>
          {words.register}
        </ButtonLink>
        <Button tone="bare" onClick={onAgain}>
          {words.again}
        </Button>
      </div>
    </div>
  );
}
