"use client";

import { formatDollars } from "@largesse/core/money";
import {
  ArrowUpRight,
  Download,
  Eye,
  EyeOff,
  Hourglass,
  KeyRound,
  LoaderCircle,
  Pause,
  Play,
  Smartphone,
  TriangleAlert,
  Wifi,
  WifiOff,
} from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { copy } from "@/content/copy";
import { download } from "@/lib/download";
import { explorerTransaction, shorten } from "@/lib/network";
import { useRoom } from "@/lib/party/hooks";
import { type HostAction, relay } from "@/lib/party/relay";
import { hostTokens } from "@/lib/party/slips";
import { type Guest, isLive, type Party } from "@/lib/party/types";
import {
  lastMinute,
  looseEndLines,
  ranked,
  settledCount,
  shortfallLine,
  sprayView,
  totalSprayed,
} from "@/lib/party/views";
import { useOrigin } from "@/lib/use-origin";
import { Button, ButtonLink, buttonClass } from "../button";
import { CopyButton } from "../copy-button";
import { HorizonLink } from "../horizon-link";
import { Message } from "../page-shell";
import { Qr } from "../qr";
import { ReloadButton } from "../reload-button";
import { RollingTotal } from "../rolling-total";
import { TestnetMark } from "../testnet-mark";
import styles from "./host-console.module.css";

const words = copy.console;

/** The host's side of a party. The private part of the link stays in this browser. */
export function HostConsole({ code }: { code: string }) {
  const [token, setToken] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    const linked = /^#([0-9a-f]{64})$/.exec(window.location.hash)?.[1];
    // Out of the address bar, so it isn't shared or photographed by accident. If this browser
    // won't keep it, the address is the only place where it survives a refresh.
    if (linked && hostTokens.save(code, linked)) {
      window.history.replaceState(null, "", window.location.pathname);
    }
    setToken(linked ?? hostTokens.find(code));
  }, [code]);

  if (token === undefined) return <Message title={copy.site.loading} />;
  if (token === null) {
    return (
      <Message title={words.notHost} hint={words.notHostHint}>
        <ButtonLink href="/app/host">{copy.site.nav.host}</ButtonLink>
        <ButtonLink href={`/p/${code}`} tone="line">
          {copy.guest.join}
        </ButtonLink>
      </Message>
    );
  }
  return <Connected code={code} token={token} />;
}

function Connected({ code, token }: { code: string; token: string }) {
  const { state } = useRoom(code, token);
  if (state.kind === "loading") return <Message title={copy.site.loading} />;
  if (state.kind === "missing") {
    return <Message title={copy.guest.notFound} hint={copy.guest.notFoundHint} />;
  }
  if (state.kind === "unreachable") {
    return (
      <Message title={copy.site.unreachable} hint={copy.site.unreachableHint}>
        <ReloadButton />
      </Message>
    );
  }
  return <Desk party={state.party} connected={state.connected} token={token} />;
}

function Desk({ party, connected, token }: { party: Party; connected: boolean; token: string }) {
  return (
    <div>
      <div className="ground-olive">
        <div className="shell flex flex-wrap items-center justify-between gap-x-8 gap-y-1 py-3">
          <h1 className="headline text-2xl [overflow-wrap:anywhere]">{party.name}</h1>
          <TestnetMark className="sm:mr-auto" />
          <p role="status" className="flex items-center gap-4 font-[640]">
            <span>{words.status[party.status]}</span>
            <span className="flex items-center gap-1.5">
              {connected ? (
                <Wifi aria-hidden="true" className="size-5" />
              ) : (
                <WifiOff aria-hidden="true" className="size-5" />
              )}
              {connected ? words.connected : words.reconnecting}
            </span>
          </p>
        </div>
      </div>
      {connected ? null : (
        <p role="alert" className="shell flex gap-2.5 pt-5 font-[640]">
          <WifiOff aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          {words.offline}
        </p>
      )}
      <div className={`shell ${styles.desk}`}>
        <section>
          <Figures party={party} />
          <Controls party={party} token={token} />
        </section>
        <aside className={styles.side}>
          {isLive(party) ? <Share party={party} token={token} /> : <Results party={party} />}
        </aside>
        {party.guests.length > 0 ? <Guests party={party} token={token} /> : null}
        {party.recent.length > 0 ? <Latest party={party} /> : null}
      </div>
    </div>
  );
}

function Figures({ party }: { party: Party }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(timer);
  }, []);
  const live = isLive(party);
  const sprayed = totalSprayed(party);
  if (live && party.guests.length === 0) {
    return (
      <>
        <p className="display text-[clamp(2.8rem,10vw,5.4rem)]">{words.emptyTitle}</p>
        <p className="mt-4 max-w-md text-lg">{words.empty}</p>
      </>
    );
  }
  /** Until somebody sprays, what's in the budgets says more than a zero. */
  const ready = live && sprayed === 0n;
  return (
    <>
      <p className="font-[650]">{ready ? words.ready : live ? words.total : words.finalTotal}</p>
      <RollingTotal
        amount={ready ? party.guests.reduce((sum, { deposit }) => sum + deposit, 0n) : sprayed}
        className="figures mt-1 text-[clamp(4.6rem,20vw,11rem)]"
      />
      {ready ? <p className="mt-3 text-lg">{words.readyHint}</p> : null}
      <dl className="mt-5 flex flex-wrap gap-x-10 gap-y-2">
        <Small name={words.budgets} count={party.guests.length} />
        {live ? <Small name={words.here} count={party.here.length} /> : null}
        {live && !ready ? (
          <Small name={words.perMinute} count={lastMinute(party.recent, now)} />
        ) : null}
      </dl>
    </>
  );
}

const Small = ({ name, count }: { name: (count: number) => string; count: number }) => (
  <div className="flex items-baseline gap-2.5">
    <dd className="figures order-first text-3xl">{count}</dd>
    <dt>{name(count)}</dt>
  </div>
);

function Controls({ party, token }: { party: Party; token: string }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  const act = async (action: HostAction) => {
    setBusy(true);
    setFailed(false);
    try {
      await relay.act(party.code, token, action);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  const done = settledCount(party);
  const paused = party.status === "paused";
  const total = totalSprayed(party);
  const short = shortfallLine(party);

  return (
    <div className="mt-8">
      {isLive(party) ? (
        <div className={styles.switches}>
          <div>
            <Button
              tone={paused ? "ink" : "line"}
              disabled={busy}
              onClick={() => act(paused ? "resume" : "pause")}
            >
              {paused ? (
                <Play aria-hidden="true" className="size-5" />
              ) : (
                <Pause aria-hidden="true" className="size-5" />
              )}
              {paused ? words.resume : words.pause}
            </Button>
            <p>{paused ? words.resumeHint : words.pauseHint}</p>
          </div>
          <div>
            <Button tone="brick" disabled={busy} onClick={() => dialog.current?.showModal()}>
              {words.end}
            </Button>
            <p>{words.endHint(party.celebrantName)}</p>
          </div>
        </div>
      ) : party.status === "settling" ? (
        <div role="status">
          <p className="flex items-center gap-3 text-xl font-[650]">
            <LoaderCircle aria-hidden="true" className="size-6 animate-spin" />
            {done > 0 ? words.settling(done, party.guests.length) : words.settlingFirst}
          </p>
          <div aria-hidden="true" className="mt-4 h-2 max-w-md bg-ink/15">
            <div
              className="h-full bg-brick transition-[width] duration-500"
              style={{ width: `${(done / Math.max(1, party.guests.length)) * 100}%` }}
            />
          </div>
        </div>
      ) : (
        <div className="max-w-xl">
          <div role="status" className="space-y-3 text-xl font-[650]">
            {party.status === "partial" ? (
              looseEndLines(party).map((line) => (
                <p key={line} className="flex gap-3">
                  <Hourglass aria-hidden="true" className="mt-1 size-5 shrink-0 text-wait" />
                  {line}
                </p>
              ))
            ) : (
              <p>
                {total > 0n
                  ? words.result(
                      formatDollars(party.settlement?.received ?? 0n),
                      party.celebrantName,
                      party.settlement?.hashes.length ?? 0,
                    )
                  : words.resultEmpty}
              </p>
            )}
            {short ? (
              <p className="flex gap-3">
                <TriangleAlert aria-hidden="true" className="mt-1 size-5 shrink-0 text-bad" />
                {short}
              </p>
            ) : null}
          </div>
          <div className="mt-5 flex flex-wrap gap-3">
            {party.status === "partial" ? (
              <Button disabled={busy} onClick={() => act("retry")}>
                {words.retry}
              </Button>
            ) : null}
            <ButtonLink
              href={`/app/r/${party.code}`}
              tone={party.status === "partial" ? "line" : "ink"}
            >
              {words.openRegister}
            </ButtonLink>
          </div>
        </div>
      )}
      {failed ? (
        <p role="alert" className="mt-4 flex gap-2.5 font-[620] text-bad">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          {words.actionFailed}
        </p>
      ) : null}
      <dialog ref={dialog} aria-labelledby="end-title" className={`${styles.dialog} ground-light`}>
        <h2 id="end-title" className="display text-5xl">
          {words.endTitle}
        </h2>
        <p className="mt-4 text-lg">
          {total > 0n
            ? words.endText(formatDollars(total), party.celebrantName, party.guests.length)
            : words.endEmpty}
        </p>
        <div className="mt-7 flex flex-wrap gap-3">
          <Button
            tone="brick"
            onClick={() => {
              dialog.current?.close();
              void act("end");
            }}
          >
            {words.end}
          </Button>
          <Button tone="line" onClick={() => dialog.current?.close()}>
            {words.cancel}
          </Button>
        </div>
      </dialog>
    </div>
  );
}

function Share({ party, token }: { party: Party; token: string }) {
  const origin = useOrigin();
  const link = `${origin}/p/${party.code}`;
  return (
    <div className={`${styles.slip} ground-olive`}>
      <h2 className="headline text-3xl">{words.share}</h2>
      <div className="mt-4 flex items-end gap-5">
        {origin ? (
          <Qr value={link} label={words.qrLabel(party.code)} className="w-36 shrink-0" />
        ) : (
          <div className="size-36" />
        )}
        <p>
          <span className="block">{words.code}</span>
          <strong className="text-[2.1rem] font-[800] tracking-[0.03em]">{party.code}</strong>
        </p>
      </div>
      <div className="mt-5 grid gap-3">
        <CopyButton tone="cream" label={words.copyLink} done={words.linkCopied} text={() => link} />
        <a
          href={`/hall/${party.code}`}
          target="_blank"
          rel="noreferrer"
          className={buttonClass("line")}
        >
          {words.openHall}
          <ArrowUpRight aria-hidden="true" className="size-5" />
        </a>
        <p className="small-print">{words.openHallHint}</p>
      </div>
      <div className="mt-5 border-t border-paper/35 pt-4">
        <h3 className="flex items-center gap-2 text-lg font-[700]">
          <KeyRound aria-hidden="true" className="size-5" />
          {words.keepLinkTitle}
        </h3>
        {hostTokens.isUnsaved(party.code) ? (
          <p role="alert" className="mt-2 font-[640] text-wait-on-olive">
            {words.forgetful}
          </p>
        ) : null}
        <p className="small-print mt-1.5">{words.keepLinkHint}</p>
        <CopyButton
          tone="line"
          size="small"
          className="mt-3"
          label={words.keepLink}
          text={() => `${origin}/app/host/${party.code}#${token}`}
        />
        <p className="small-print mt-4">{words.dayCloses}</p>
      </div>
    </div>
  );
}

function Results({ party }: { party: Party }) {
  const hashes = party.settlement?.hashes ?? [];
  if (hashes.length === 0) return null;
  return (
    <div className={`${styles.slip} ground-paper`}>
      <h2 className="headline text-2xl">{copy.register.transactions}</h2>
      <ul className="typed mt-3">
        {hashes.map((hash) => (
          <li key={hash} className="flex flex-wrap items-center gap-x-4 border-t border-ink/35">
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
    </div>
  );
}

function Guests({ party, token }: { party: Party; token: string }) {
  const guests = useMemo(() => {
    const sprayed = ranked(party.guests);
    return [...sprayed, ...party.guests.filter((guest) => guest.sprayed === 0n)];
  }, [party.guests]);
  return (
    <section className={styles.guests}>
      <h2 className="headline text-3xl">{words.guests}</h2>
      <ul className="mt-4 border-b border-ink/30">
        {guests.map((guest) => (
          <GuestRow key={guest.id} guest={guest} party={party} token={token} />
        ))}
      </ul>
      <p className="small-print mt-3 text-ink-soft">{words.hiddenHint}</p>
      {totalSprayed(party) > 0n ? <SignedTotals party={party} token={token} /> : null}
    </section>
  );
}

/** What the server settles with, for the host to keep. It takes our word out of the payment. */
function SignedTotals({ party, token }: { party: Party; token: string }) {
  const [failed, setFailed] = useState(false);
  const save = async () => {
    setFailed(false);
    try {
      const totals = await relay.signedTotals(party.code, token);
      const name = `largesse-${party.code}-signed-totals.json`;
      download(name, "application/json", JSON.stringify(totals, null, 2));
    } catch {
      setFailed(true);
    }
  };
  return (
    <div className="mt-7 max-w-xl border-t border-ink/30 pt-5">
      <h3 className="text-lg font-[700]">{words.totalsTitle}</h3>
      <p className="mt-1.5">
        {(isLive(party) ? words.totalsHint : words.totalsDone)(party.celebrantName)}
      </p>
      <Button tone="line" size="small" className="mt-3" onClick={save}>
        <Download aria-hidden="true" className="size-5" />
        {words.totals}
      </Button>
      {failed ? (
        <p role="alert" className="mt-3 font-[620] text-bad">
          {words.totalsFailed}
        </p>
      ) : null}
    </div>
  );
}

function GuestRow({ guest, party, token }: { guest: Guest; party: Party; token: string }) {
  const [failed, setFailed] = useState(false);
  const share = Number((guest.sprayed * 1000n) / (guest.deposit || 1n)) / 10;
  const Icon = guest.hidden ? Eye : EyeOff;
  const here = party.here.includes(guest.id);
  const state: Record<Guest["state"], ReactNode> = {
    open: words.budgetOpen,
    closing: words.budgetSettling,
    closed: guest.returned === null ? null : words.returned(formatDollars(guest.returned)),
    failed: <span className="text-bad">{words.budgetFailed}</span>,
    refund_pending: (
      <span className="font-[640] text-wait">
        {words.budgetRefund(formatDollars(guest.remaining ?? 0n))}
      </span>
    ),
  };
  return (
    <li className={styles.guest}>
      <div className="min-w-0">
        <p className={`truncate text-lg font-[680] ${guest.hidden ? "line-through" : ""}`}>
          {guest.name}
          {guest.place ? <span className="font-[450]"> {guest.place}</span> : null}
        </p>
        {isLive(party) ? (
          <p
            className={`small-print flex items-center gap-1.5 ${here ? "font-[640] text-good" : "text-ink-soft"}`}
          >
            <Smartphone aria-hidden="true" className="size-4 shrink-0" />
            {here ? words.phoneOn : words.phoneOff}
          </p>
        ) : null}
        <div aria-hidden="true" className="mt-1.5 h-1 bg-ink/15">
          <div className="h-full bg-olive" style={{ width: `${share}%` }} />
        </div>
      </div>
      <p className="text-right tabular-nums">
        <b className="font-[700]">
          {words.sprayedOf(formatDollars(guest.sprayed), formatDollars(guest.deposit))}
        </b>
        <span className="small-print block">{state[guest.state]}</span>
      </p>
      {isLive(party) ? (
        <button
          type="button"
          onClick={() => {
            setFailed(false);
            relay
              .setHidden(party.code, token, guest.id, !guest.hidden)
              .catch(() => setFailed(true));
          }}
          className={`grid size-11 place-items-center hover:bg-ink/10 ${failed ? "text-bad" : ""}`}
        >
          <Icon aria-hidden="true" className="size-5" />
          <span className="sr-only">
            {`${guest.hidden ? words.showName : words.hideName}: ${guest.name}`}
          </span>
        </button>
      ) : null}
    </li>
  );
}

function Latest({ party }: { party: Party }) {
  return (
    <section className={styles.latest}>
      <h2 className="headline text-3xl">{words.recent}</h2>
      <ol className="mt-4">
        {party.recent.slice(0, 8).map((spray) => {
          const view = sprayView(party, spray);
          return (
            <li
              key={spray.seq}
              className="flex justify-between gap-4 border-t border-ink/30 py-2.5 text-lg"
            >
              <span className="truncate">{view.name}</span>
              <b className="tabular-nums">${view.denomination}</b>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
