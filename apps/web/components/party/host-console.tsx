"use client";

import { formatDollars } from "@largesse/core/money";
import { useEffect, useRef, useState } from "react";
import { copy } from "@/content/copy";
import { publicName } from "@/lib/party/hall-view";
import { lastMinute, totalSprayed } from "@/lib/party/totals";
import type { Guest, Party, PartyRoom } from "@/lib/party/types";
import { useRoom } from "@/lib/party/use-party";
import { useOrigin } from "@/lib/use-origin";
import { Button, ButtonLink, buttonClass } from "../button";
import { Note } from "../note";
import { Message } from "../page-shell";
import { Qr } from "../qr";
import { ReloadButton } from "../reload-button";
import { RollingTotal } from "../rolling-total";
import { TransactionLinks } from "../transaction-link";

const words = copy.console;

export function HostConsole({ code }: { code: string }) {
  const { room, state } = useRoom(code);
  if (state.kind === "loading") return <Message title={copy.site.loading} />;
  if (state.kind === "unreachable") {
    return (
      <Message title={copy.site.unreachable}>
        <ReloadButton />
      </Message>
    );
  }
  if (state.kind === "missing" || !room?.isHost()) {
    return (
      <Message title={words.tokenInvalid}>
        <ButtonLink href="/host">{copy.site.nav.host}</ButtonLink>
      </Message>
    );
  }
  return <Desk party={state.party} connected={state.connected} room={room} />;
}

function Desk({ party, connected, room }: { party: Party; connected: boolean; room: PartyRoom }) {
  const now = useClock();
  const closing = party.status === "settling" || party.status === "settled";
  const figures = [
    { label: words.guestsJoined, value: party.guests.length },
    {
      label: words.channelsOpen,
      value: party.guests.filter((guest) => guest.close !== "closed").length,
    },
    { label: words.flicksPerMinute, value: closing ? 0 : lastMinute(party.recent, now) },
  ];

  return (
    <div>
      {connected ? null : (
        <p role="status" className="bg-gold px-4 py-1.5 text-center font-semibold">
          {words.reconnecting}
        </p>
      )}
      <div className="shell py-8 lg:py-12">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h1 className="font-display text-4xl leading-tight [overflow-wrap:anywhere] sm:text-5xl">
            {party.name}
          </h1>
          <p className="text-lg font-semibold">
            {copy.guest.forWhom(party.celebrantName)}
            <span className="ml-3 rounded-[0.3rem] bg-ink px-2 py-0.5 text-base text-ivory">
              {words.status[party.status]}
            </span>
          </p>
        </div>

        <div
          className={`mt-8 grid grid-cols-1 items-start gap-8 lg:gap-14 ${closing ? "" : "lg:grid-cols-[19rem_minmax(0,1fr)]"}`}
        >
          {closing ? null : <Invite code={party.code} />}
          <div className="min-w-0">
            <p className="text-lg font-semibold">{words.totalSprayed}</p>
            <RollingTotal
              amount={totalSprayed(party)}
              className="font-display text-[clamp(3.5rem,13vw,6.5rem)]"
            />
            <dl className="mt-3 grid grid-cols-3 border-y-2 border-ink">
              {figures.map((figure) => (
                <div
                  key={figure.label}
                  className="flex flex-col justify-between gap-1 border-rule py-3 pr-3 not-first:border-l not-first:pl-4"
                >
                  <dt className="text-sm leading-tight text-quiet sm:text-base">{figure.label}</dt>
                  <dd className="text-2xl font-bold sm:text-3xl">{figure.value}</dd>
                </div>
              ))}
            </dl>
            {closing ? <Closing party={party} room={room} /> : <Live party={party} room={room} />}
          </div>
        </div>
      </div>
    </div>
  );
}

function Invite({ code }: { code: string }) {
  const origin = useOrigin();
  const [copied, setCopied] = useState(false);
  const link = `${origin}/p/${code}`;

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <section
      aria-label={words.code}
      className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-center gap-x-5 gap-y-4 bg-forest p-4 text-ivory sm:grid-cols-[11rem_minmax(0,1fr)] lg:block lg:space-y-4 lg:p-5"
    >
      {origin ? (
        <Qr value={link} label={words.qrLabel(code)} className="w-full" />
      ) : (
        <div className="aspect-square bg-leaf" />
      )}
      <div>
        <p className="text-mist">{words.code}</p>
        <p className="font-display text-[clamp(1.75rem,8vw,2.75rem)] leading-tight tracking-wider lg:text-[2.6rem]">
          {code}
        </p>
      </div>
      <div className="col-span-2 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-1">
        <Button
          tone="gold"
          onClick={async () => {
            await navigator.clipboard.writeText(link);
            setCopied(true);
          }}
        >
          <span role="status">{copied ? words.linkCopied : words.copyLink}</span>
        </Button>
        <a
          href={`/hall/${code}`}
          target="_blank"
          rel="noreferrer"
          className={buttonClass("outlineDark")}
        >
          {words.openHall}
        </a>
      </div>
    </section>
  );
}

function Live({ party, room }: { party: Party; room: PartyRoom }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const paused = party.status === "paused";
  return (
    <>
      <div className="mt-6 flex flex-wrap gap-3">
        <Button tone="outline" aria-pressed={paused} onClick={() => room.setPaused(!paused)}>
          {paused ? words.resume : words.pause}
        </Button>
        <Button tone="coral" onClick={() => dialog.current?.showModal()}>
          {words.end}
        </Button>
      </div>
      <dialog
        ref={dialog}
        aria-labelledby="end-title"
        className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-note bg-sheet p-6 text-ink backdrop:bg-night/75"
      >
        <h2 id="end-title" className="font-display text-2xl leading-snug">
          {words.endConfirm}
        </h2>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button
            tone="coral"
            onClick={() => {
              dialog.current?.close();
              room.end();
            }}
          >
            {words.end}
          </Button>
          <Button tone="outline" onClick={() => dialog.current?.close()}>
            {words.cancel}
          </Button>
        </div>
      </dialog>
      {party.guests.length === 0 ? (
        <p className="mt-10 text-xl font-semibold">{words.empty}</p>
      ) : (
        <div className="mt-10 grid grid-cols-1 gap-10 xl:grid-cols-2">
          <LastSprays party={party} />
          <section>
            <h2 className="font-display text-2xl">{words.guests}</h2>
            <ul className="mt-3 border-b border-rule">
              {party.guests.map((guest) => (
                <li
                  key={guest.id}
                  className="flex items-center justify-between gap-4 border-t border-rule py-2"
                >
                  <div className="min-w-0">
                    <GuestName guest={guest} />
                    <p className="text-quiet">
                      {words.sprayedOf(formatDollars(guest.sprayed), formatDollars(guest.deposit))}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => room.setHidden(guest.id, !guest.hidden)}
                    className="min-h-11 shrink-0 px-2 font-medium underline underline-offset-4"
                  >
                    {guest.hidden ? words.showName : words.hideName}
                    <span className="sr-only"> {guest.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </>
  );
}

function GuestName({ guest }: { guest: Guest }) {
  return (
    <p className="truncate text-lg font-semibold">
      {guest.name}
      {guest.place ? <span className="font-normal text-quiet"> {guest.place}</span> : null}
    </p>
  );
}

function LastSprays({ party }: { party: Party }) {
  return (
    <section>
      <h2 className="font-display text-2xl">{words.lastSprays}</h2>
      {party.recent.length === 0 ? (
        <p className="mt-3 text-quiet">{words.noSprays}</p>
      ) : (
        <ol className="mt-3 border-b border-rule">
          {party.recent.slice(0, 10).map((spray) => (
            <li
              key={spray.id}
              className="flex h-12 items-center gap-3 border-t border-rule text-lg"
            >
              <Note denomination={spray.denomination} className="h-7 w-16 object-contain" />
              <span className="min-w-0 flex-1 truncate font-semibold">
                {publicName(party.guests.find((guest) => guest.id === spray.guestId))}
              </span>
              <span className="font-semibold">${spray.denomination}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function Closing({ party, room }: { party: Party; room: PartyRoom }) {
  const total = party.guests.length;
  const closed = party.guests.filter((guest) => guest.close === "closed").length;
  const failed = party.guests.filter((guest) => guest.close === "failed").length;
  const settlement = party.settlement;
  const sprayed = totalSprayed(party);
  const line =
    settlement?.step === "closing"
      ? words.closing(closed, total)
      : settlement?.step === "paying"
        ? words.paying(party.celebrantName)
        : settlement?.step === "partial"
          ? words.partial(failed)
          : sprayed === 0n
            ? words.resultEmpty
            : words.result(
                formatDollars(sprayed),
                party.celebrantName,
                settlement?.transactions ?? 0,
              );
  const row = {
    open: "",
    closing: words.closingRow,
    closed: words.closedRow,
    failed: words.failedRow,
  };

  return (
    <section className="mt-8">
      <p role="status" className="font-display text-2xl leading-snug sm:text-3xl">
        {line}
      </p>
      {settlement?.step === "closing" ? (
        <div aria-hidden="true" className="mt-4 h-3 overflow-hidden rounded-[3px] bg-rule">
          <div
            className="h-full bg-fern transition-[width] duration-500"
            style={{ width: `${total === 0 ? 100 : (closed / total) * 100}%` }}
          />
        </div>
      ) : null}
      {settlement?.step === "partial" ? (
        <Button tone="coral" className="mt-4" onClick={() => room.retry()}>
          {words.retry}
        </Button>
      ) : null}
      {party.status === "settled" ? (
        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3">
          <ButtonLink href={`/r/${party.code}`}>{words.openRegister}</ButtonLink>
          <TransactionLinks hashes={settlement?.hashes ?? []} className="text-quiet" />
        </div>
      ) : null}
      <ul className="mt-6 border-b border-rule">
        {party.guests.map((guest) => (
          <li key={guest.id} className="flex justify-between gap-4 border-t border-rule py-2.5">
            <GuestName guest={guest} />
            <p
              className={`shrink-0 text-right ${guest.close === "failed" ? "font-semibold text-coral-deep" : "text-quiet"}`}
            >
              {guest.returned === null
                ? row[guest.close]
                : words.returned(formatDollars(guest.returned))}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Ticks so "flicks per minute" falls when nobody is spraying. */
function useClock() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 2000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
