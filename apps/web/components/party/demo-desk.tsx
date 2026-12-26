"use client";

import { formatDollars } from "@largesse/core/money";
import { useEffect, useRef, useState } from "react";
import { copy } from "@/content/copy";
import { type Denomination, denominations } from "@/lib/notes";
import { loadClient } from "@/lib/party/client";
import { useDrops, useHallView } from "@/lib/party/hall-view";
import { totalSprayed } from "@/lib/party/totals";
import type { DemoStep, Party } from "@/lib/party/types";
import { usePadStatus } from "@/lib/party/use-pad-status";
import { useFlicks, useRoom } from "@/lib/party/use-party";
import { Button, ButtonLink } from "../button";
import { HallStage } from "../hall-stage";
import { NoteFan } from "../note";
import { Phone } from "../phone";
import { SprayPad } from "../spray-pad";
import { TransactionLinks } from "../transaction-link";
import { StepList } from "./step-list";

type Phase =
  { at: "start" } | { at: "opening"; step: DemoStep } | { at: "live" } | { at: "failed" };

const DEMO_NOTES: readonly Denomination[] = denominations.filter((value) => value <= 20);
const steps: { step: DemoStep; label: string }[] = [
  { step: "opening", label: copy.demo.openingParty },
  { step: "funding", label: copy.demo.fundingGuests },
  { step: "ready", label: copy.demo.ready },
];

export function DemoDesk() {
  const [phase, setPhase] = useState<Phase>({ at: "start" });
  const [code, setCode] = useState<string | null>(null);
  const [playing, setPlaying] = useState(0);
  const { room, state } = useRoom(code);
  const party = state.kind === "ready" ? state.party : null;
  const guest = party?.guests[playing] ?? null;
  const flicks = useFlicks(room, guest?.id ?? null);
  const padStatus = usePadStatus(flicks, state.kind === "ready" && state.connected);
  const { top, last } = useHallView(party);
  const source = useDrops(room);
  const total = party ? totalSprayed(party) : 0n;
  const over = party?.status === "settling" || party?.status === "settled";

  const hall = useRef<HTMLElement>(null);

  const live = phase.at === "live" && party !== null;

  // On a phone, bring the hall to the top so the notes and the pad fit on one screen.
  useEffect(() => {
    if (live && window.matchMedia("(max-width: 63.99rem)").matches) {
      hall.current?.scrollIntoView({ block: "start" });
    }
  }, [live]);

  const start = async () => {
    setCode(null);
    setPlaying(0);
    setPhase({ at: "opening", step: "opening" });
    try {
      const client = await loadClient();
      if (!client) {
        setPhase({ at: "failed" });
        return;
      }
      setCode(await client.startDemo((step) => setPhase({ at: "opening", step })));
      setPhase({ at: "live" });
    } catch (error) {
      console.error("The demo party didn't open", error);
      setPhase({ at: "failed" });
    }
  };

  return (
    <div className="flex flex-1 flex-col bg-night text-ivory">
      <p className="border-t border-ivory/15 px-4 py-2 text-center text-sm font-medium text-mist">
        {copy.demo.bar} {copy.demo.dollars}
      </p>
      <div className="mx-auto grid w-full max-w-[110rem] flex-1 gap-4 px-3 pb-4 sm:px-5 sm:pb-6 lg:min-h-[36rem] lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-6">
        <section
          ref={hall}
          aria-label={copy.hall.screen(copy.demo.title)}
          className="sticky top-0 z-10 h-[38svh] min-h-52 overflow-hidden rounded-note ring-1 ring-ivory/25 lg:static lg:h-auto"
        >
          <HallStage
            partyName={copy.demo.title}
            total={total}
            top={top}
            last={last}
            source={source}
            notice={party?.status === "settling" ? copy.hall.settling : null}
          >
            {party?.status === "settled" ? (
              <p className="max-w-[14em] text-center font-display text-[clamp(1.5rem,min(5cqw,10cqh),4.5rem)] leading-tight">
                {copy.console.settled}
              </p>
            ) : phase.at === "start" ? (
              <NoteFan className="hidden scale-125 lg:block xl:scale-150" />
            ) : null}
          </HallStage>
        </section>

        <section aria-label={copy.demo.playing} className="flex min-h-0 flex-col gap-3">
          {phase.at === "live" && party && !over && guest ? (
            <>
              <fieldset className="grid grid-cols-2 gap-1 rounded-note bg-forest p-1">
                <legend className="sr-only">{copy.demo.switchGuest}</legend>
                {party.guests.map((one, i) => (
                  <label
                    key={one.id}
                    className="cursor-pointer rounded-[0.3rem] px-1 py-2.5 text-center text-sm font-semibold text-mist has-checked:bg-ivory has-checked:text-ink has-focus-visible:outline-3 has-focus-visible:outline-gold"
                  >
                    <input
                      type="radio"
                      name="guest"
                      checked={i === playing}
                      onChange={() => setPlaying(i)}
                      className="sr-only"
                    />
                    {copy.demo.guests[i] ?? one.name}
                  </label>
                ))}
              </fieldset>
              <Phone className="h-[max(21rem,46svh)] lg:h-auto lg:max-h-[40rem] lg:min-h-0 lg:flex-1">
                <SprayPad
                  name={copy.demo.guests[playing] ?? guest.name}
                  deposit={guest.deposit}
                  sprayed={guest.sprayed}
                  pending={flicks.pending}
                  status={padStatus}
                  denominations={DEMO_NOTES}
                  onFlick={flicks.flick}
                />
              </Phone>
              <Button
                tone="coral"
                disabled={total === 0n || flicks.pending > 0n}
                onClick={() => room?.end()}
              >
                {copy.demo.end}
              </Button>
              {total === 0n ? (
                <p className="text-center text-sm text-mist">{copy.demo.nothingSprayed}</p>
              ) : null}
            </>
          ) : phase.at === "live" && party && over ? (
            <Closing party={party} total={total} onRetry={() => room?.retry()} onAgain={start} />
          ) : (
            <div className="flex flex-1 flex-col justify-center gap-6 py-6">
              <h1 className="font-display text-4xl leading-tight">{copy.demo.title}</h1>
              <p className="text-lg text-mist">{copy.demo.intro}</p>
              {phase.at === "opening" ? (
                <StepList steps={steps} current={phase.step} />
              ) : (
                <>
                  {phase.at === "failed" ? (
                    <p role="alert" className="font-semibold text-gold">
                      {copy.demo.unreachable}
                    </p>
                  ) : null}
                  <Button tone="gold" onClick={start}>
                    {phase.at === "failed" ? copy.demo.retry : copy.demo.start}
                  </Button>
                  {phase.at === "failed" ? (
                    <ButtonLink href="/evidence" tone="outlineDark">
                      {copy.demo.recordedRuns}
                    </ButtonLink>
                  ) : null}
                </>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function Closing({
  party,
  total,
  onRetry,
  onAgain,
}: {
  party: Party;
  total: bigint;
  onRetry: () => void;
  onAgain: () => void;
}) {
  const settlement = party.settlement;
  const failed = party.guests.filter((guest) => guest.close === "failed");
  if (party.status === "settling" && settlement?.step !== "partial") {
    return (
      <div className="flex flex-1 flex-col justify-center py-6">
        <StepList
          steps={[
            { step: "closing", label: copy.demo.closing(party.guests.length) },
            { step: "paying", label: copy.demo.paying },
          ]}
          current={settlement?.step ?? "closing"}
        />
      </div>
    );
  }
  return (
    <div className="flex flex-1 flex-col justify-center gap-5 py-6">
      {failed.length > 0 ? (
        <div role="alert" className="space-y-3">
          {failed.map((guest) => (
            <p key={guest.id} className="text-lg font-semibold text-gold">
              {copy.demo.settlementFailed(guest.name)}
            </p>
          ))}
          <Button tone="gold" onClick={onRetry}>
            {copy.demo.retry}
          </Button>
        </div>
      ) : (
        <p role="status" className="font-display text-2xl leading-snug">
          {copy.demo.closed(formatDollars(total), settlement?.transactions ?? 0)}
        </p>
      )}
      <dl className="border-b border-ivory/25">
        {party.guests.map((guest) => (
          <div key={guest.id} className="border-t border-ivory/25 py-3">
            <dt className="font-semibold">
              {guest.name}, {guest.place}
            </dt>
            <dd className="flex justify-between text-mist">
              <span>
                {formatDollars(guest.sprayed)} {copy.register.columns.sprayed.toLowerCase()}
              </span>
              <span>
                {guest.returned === null
                  ? copy.console.failedRow
                  : copy.demo.returned(formatDollars(guest.returned))}
              </span>
            </dd>
          </div>
        ))}
      </dl>
      <TransactionLinks hashes={settlement?.hashes ?? []} className="text-sm text-mist" />
      <Button tone="gold" onClick={onAgain}>
        {copy.demo.again}
      </Button>
      <ButtonLink href={`/r/${party.code}`} tone="outlineDark">
        {copy.demo.openRegister}
      </ButtonLink>
    </div>
  );
}
