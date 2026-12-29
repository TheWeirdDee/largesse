"use client";

import { Pause, Play } from "lucide-react";
import { useMemo, useState } from "react";
import { copy } from "@/content/copy";
import { useRoom } from "@/lib/party/hooks";
import { DEMO_SEATS } from "@/lib/party/opening";
import { type HostAction, relay } from "@/lib/party/relay";
import { hostTokens, type Seat, slips } from "@/lib/party/slips";
import { isLive, type Party } from "@/lib/party/types";
import { totalSprayed } from "@/lib/party/views";
import { AppBar, AppShell } from "../app-shell";
import { Button } from "../button";
import { BudgetPanel } from "../guest/budget-panel";
import controls from "../hall/controls.module.css";
import { LiveHall } from "../hall/live-hall";
import { type Sound, SoundControls } from "../hall/sound";
import { Message } from "../page-shell";
import { TestnetMark } from "../testnet-mark";
import styles from "./desk.module.css";
import { Outcome } from "./outcome";

const words = copy.demo;

/** The hall, two guests' phones and the host's switch, all on one table and all live. */
export function Desk({
  code,
  sound,
  onAgain,
}: {
  code: string;
  sound: Sound;
  onAgain: () => void;
}) {
  const { room, state } = useRoom(code);
  const [seat, setSeat] = useState<Seat>("0");
  const slip = useMemo(() => slips.find(code, seat), [code, seat]);

  if (state.kind !== "ready") {
    return (
      <AppShell>
        <Message
          title={
            state.kind === "loading"
              ? copy.site.loading
              : state.kind === "missing"
                ? copy.guest.over
                : copy.site.unreachable
          }
        >
          {state.kind === "loading" ? null : <Button onClick={onAgain}>{words.again}</Button>}
        </Message>
      </AppShell>
    );
  }
  const { party, connected } = state;

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <AppBar />
      </div>
      <main id="content" className={styles.desk}>
        <h1 className="sr-only">{words.pageTitle}</h1>
        <section aria-label={words.hall} className={styles.hall}>
          <LiveHall room={room} party={party} connected={connected} invite onNote={sound.onNote} />
          <div className={`${controls.controls} ${styles.controls}`}>
            <SoundControls sound={sound} songs />
          </div>
        </section>
        {isLive(party) ? <HostStrip party={party} /> : null}
        <section aria-label={words.phone} className={styles.phone}>
          {isLive(party) && slip ? (
            <BudgetPanel
              key={seat}
              room={room}
              party={party}
              connected={connected}
              slip={slip}
              header={<SeatPicker seat={seat} onChange={setSeat} />}
            />
          ) : (
            <Outcome party={party} onAgain={onAgain} />
          )}
        </section>
      </main>
    </div>
  );
}

function SeatPicker({ seat, onChange }: { seat: Seat; onChange: (seat: Seat) => void }) {
  return (
    <div className={styles.top}>
      <fieldset className={styles.seats}>
        <legend className="float-left mr-3 font-[600]">{words.playing}</legend>
        {DEMO_SEATS.map((one, i) => (
          <label key={one}>
            <input
              type="radio"
              name="seat"
              className="sr-only"
              checked={seat === one}
              onChange={() => onChange(one)}
            />
            {words.guests[i]}
          </label>
        ))}
      </fieldset>
      <TestnetMark brief />
    </div>
  );
}

function HostStrip({ party }: { party: Party }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const empty = totalSprayed(party) === 0n;
  const paused = party.status === "paused";

  const act = async (action: HostAction) => {
    setBusy(true);
    setFailed(false);
    try {
      await relay.act(party.code, hostTokens.find(party.code) ?? "", action);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const Icon = paused ? Play : Pause;
  return (
    <section aria-label={words.host} className={`${styles.host} ground-light`}>
      <p className={styles.hint} aria-live="polite">
        <b className="block font-[720] max-[22rem]:sr-only">{words.host}</b>
        {failed ? copy.console.actionFailed : empty ? words.nothingYet : words.endHint}
      </p>
      <Button
        tone="line"
        size="small"
        disabled={busy}
        onClick={() => act(paused ? "resume" : "pause")}
      >
        <Icon aria-hidden="true" className="size-5" />
        <span className={styles.wordy}>{paused ? copy.console.resume : copy.console.pause}</span>
      </Button>
      <Button tone="brick" size="small" disabled={busy || empty} onClick={() => act("end")}>
        {words.end}
      </Button>
    </section>
  );
}
