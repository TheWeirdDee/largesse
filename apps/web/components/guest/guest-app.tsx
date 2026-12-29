"use client";

import type { WireParty } from "@largesse/core/wire";
import { Maximize2, Minimize2 } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { copy } from "@/content/copy";
import type { Person } from "@/lib/party/funding";
import { useRoom } from "@/lib/party/hooks";
import type { Room } from "@/lib/party/room";
import { type Slip, slips } from "@/lib/party/slips";
import { isLive, type Party } from "@/lib/party/types";
import { HomeLink } from "../brand";
import { ButtonLink } from "../button";
import controls from "../hall/controls.module.css";
import { LiveHall } from "../hall/live-hall";
import { SoundControls, useHallSound } from "../hall/sound";
import { ReloadButton } from "../reload-button";
import { BudgetStep } from "./budget-step";
import { Farewell } from "./farewell";
import styles from "./guest.module.css";
import { IdentityStep } from "./identity-step";
import { Invitation } from "./invitation";
import { SprayScreen } from "./spray-screen";

type Step = "invitation" | "identity" | "budget";

/** Everything a guest sees at one party: the invitation, their budget, the spraying, the thanks. */
export function GuestApp({ code, first }: { code: string; first: WireParty | null }) {
  const { room, state } = useRoom(code, null, first);
  if (state.kind === "ready") {
    return <Guest room={room} party={state.party} connected={state.connected} />;
  }
  if (state.kind === "loading") return <Notice title={copy.site.loading} busy />;
  if (state.kind === "missing") {
    return (
      <Notice title={copy.guest.notFound} hint={copy.guest.notFoundHint}>
        <ButtonLink href="/app" tone="cream">
          {copy.site.nav.join}
        </ButtonLink>
      </Notice>
    );
  }
  return (
    <Notice title={copy.site.unreachable} hint={copy.site.unreachableHint}>
      <ReloadButton tone="cream" />
      <ButtonLink href="/app/recover" tone="line">
        {copy.site.footer.recover}
      </ButtonLink>
    </Notice>
  );
}

function Guest({
  room,
  party,
  connected,
}: {
  room: Room | null;
  party: Party;
  connected: boolean;
}) {
  const [slip, setSlip] = useState<Slip | null>(null);
  const [step, setStep] = useState<Step>("invitation");
  const [person, setPerson] = useState<Person>({ name: "", place: null });

  useEffect(() => {
    const known = slips.find(party.code);
    if (!known) return;
    setPerson({ name: known.name, place: known.place });
    if (known.guest) setSlip(known);
    else setStep("budget");
  }, [party.code]);

  const start = useCallback((ready: Slip) => setSlip(ready), []);
  const me = slip ? party.guests.find(({ channel }) => channel === slip.channel) : undefined;

  if (slip && (!me || (isLive(party) && me.state === "open"))) {
    return (
      <Frame room={room} party={party} connected={connected} me={me?.id} joined>
        <SprayScreen room={room} party={party} slip={slip} connected={connected} />
      </Frame>
    );
  }
  if (me && slip) {
    return (
      <Frame room={room} party={party} connected={connected} me={me.id} joined>
        <Farewell party={party} guest={me} slip={slip} />
      </Frame>
    );
  }
  if (!isLive(party) && step !== "budget") {
    return (
      <Notice title={copy.guest.over}>
        <ButtonLink href={`/app/r/${party.code}`} tone="cream">
          {copy.guest.ended.register}
        </ButtonLink>
      </Notice>
    );
  }
  return (
    <Frame room={room} party={party} connected={connected}>
      {step === "invitation" ? (
        <Invitation party={party} onJoin={() => setStep("identity")} />
      ) : step === "identity" ? (
        <IdentityStep
          person={person}
          onBack={() => setStep("invitation")}
          onNext={(next) => {
            setPerson(next);
            setStep("budget");
          }}
        />
      ) : (
        <BudgetStep
          party={party}
          person={person}
          onBack={() => setStep("identity")}
          onReady={start}
        />
      )}
    </Frame>
  );
}

/**
 * On a wide screen the guest has the hall beside them. On a phone it comes once they have joined:
 * a strip above the notes, which a tap opens over the whole screen. It is one and the same hall on
 * the page's one connection, so nothing starts anew and the notes underneath stay as they were.
 */
function Frame({
  room,
  party,
  connected,
  me,
  joined = false,
  children,
}: {
  room: Room | null;
  party: Party;
  connected: boolean;
  me?: string | undefined;
  joined?: boolean;
  children: ReactNode;
}) {
  const [wide, setWide] = useState(false);
  const [open, setOpen] = useState(false);
  const sound = useHallSound();
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const update = () => setWide(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    if (!open) return;
    const onKey = ({ key }: KeyboardEvent) => {
      if (key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const Size = open ? Minimize2 : Maximize2;
  return (
    <div className={styles.frame} data-joined={joined || undefined}>
      {wide || joined ? (
        <section aria-label={copy.hall.live} data-open={open || undefined} className={styles.hall}>
          <LiveHall room={room} party={party} connected={connected} me={me} onNote={sound.onNote} />
          <div className={`${controls.controls} ${styles.controls}`}>
            <SoundControls sound={sound} slider={wide || open} />
            <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
              <Size aria-hidden="true" />
              {!open ? copy.hall.expand : isLive(party) ? copy.hall.shrink : copy.hall.close}
            </button>
          </div>
        </section>
      ) : null}
      <main id="content" inert={open} className={styles.side}>
        {children}
      </main>
    </div>
  );
}

function Notice({
  title,
  hint,
  busy = false,
  children,
}: {
  title: string;
  hint?: string;
  busy?: boolean;
  children?: ReactNode;
}) {
  return (
    <main className="ground-deep flex min-h-svh flex-col p-[clamp(1.25rem,5vw,3.5rem)]">
      <HomeLink />
      <div className="my-auto max-w-3xl py-12">
        <h1 role={busy ? "status" : undefined} className="display text-[clamp(2.6rem,11vw,6rem)]">
          {title}
        </h1>
        {hint ? <p className="mt-5 max-w-lg text-lg">{hint}</p> : null}
        {children ? <div className="mt-8 flex flex-wrap gap-3">{children}</div> : null}
      </div>
    </main>
  );
}
