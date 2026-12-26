"use client";

import { dollars } from "@largesse/core/money";
import { useCallback, useEffect, useRef, useState } from "react";
import { copy } from "@/content/copy";
import { type Denomination, denominations } from "@/lib/notes";
import type { Drop } from "@/lib/rain-engine";
import { Button } from "./button";
import { HallStage } from "./hall-stage";
import { Phone } from "./phone";
import { type PadStatus, SprayPad } from "./spray-pad";

const BUDGET = dollars(200n);
const OPENING: Denomination[] = [20, 5, 1, 100, 5, 20, 1, 5, 20, 5];

/** The front page's toy hall. Only the visitor's own flicks count, and no money is involved. */
export function PlayHall() {
  const listeners = useRef(new Set<(drop: Drop) => void>());
  const [sprayed, setSprayed] = useState(0n);
  const [last, setLast] = useState<{ id: string; denomination: Denomination } | null>(null);
  const [status, setStatus] = useState<PadStatus>("idle");

  const source = useCallback((listener: (drop: Drop) => void) => {
    listeners.current.add(listener);
    return () => listeners.current.delete(listener);
  }, []);

  const send = useCallback((drop: Drop) => {
    for (const listener of listeners.current) listener(drop);
  }, []);

  // A few unnamed notes drift down first, so the hall doesn't start empty.
  useEffect(() => {
    const timers = OPENING.map((denomination, i) =>
      setTimeout(() => send({ denomination, name: "" }), 500 + i * 420),
    );
    return () => timers.forEach(clearTimeout);
  }, [send]);

  useEffect(() => {
    if (!last) return;
    setStatus("landed");
    const timer = setTimeout(() => setStatus("idle"), 1500);
    return () => clearTimeout(timer);
  }, [last]);

  const flick = (denomination: Denomination) => {
    setSprayed((before) => before + dollars(BigInt(denomination)));
    setLast((before) => ({ id: String(Number(before?.id ?? 0) + 1), denomination }));
    send({ denomination, name: copy.landing.play.name });
  };

  return (
    <div className="relative pb-0 sm:pb-14 sm:pl-6">
      <div className="h-72 overflow-hidden rounded-note shadow-[0_30px_80px_-30px_#000] ring-1 ring-ivory/25 xs:h-80 sm:h-[29rem] sm:rounded-lg sm:[--strip-end:17.5rem] lg:h-[33rem] lg:[--strip-end:18.5rem]">
        <HallStage
          partyName={copy.landing.play.party}
          total={sprayed}
          top={[]}
          last={last ? { ...last, name: copy.landing.play.name, place: null } : null}
          source={source}
        />
      </div>
      <div className="mx-auto mt-4 max-w-sm sm:absolute sm:right-5 sm:bottom-0 sm:mt-0 sm:w-60 lg:w-64">
        <Phone className="h-[25rem] sm:h-[26rem] lg:h-[28rem]">
          <SprayPad
            name={copy.landing.play.invite}
            deposit={BUDGET}
            sprayed={sprayed}
            pending={0n}
            status={status}
            denominations={denominations}
            onFlick={flick}
          />
        </Phone>
      </div>
      <p className="mt-3 text-center text-sm text-mist sm:absolute sm:bottom-3 sm:left-6 sm:mt-0 sm:max-w-[45%] sm:text-left">
        {copy.landing.play.about}{" "}
        {sprayed === BUDGET ? (
          <Button tone="outlineDark" className="ml-1 min-h-9 py-1" onClick={() => setSprayed(0n)}>
            {copy.landing.play.refill}
          </Button>
        ) : null}
      </p>
    </div>
  );
}
