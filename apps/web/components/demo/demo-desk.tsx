"use client";

import { useCallback, useEffect, useState } from "react";
import { DEMO_SEATS } from "@/lib/party/opening";
import { slips } from "@/lib/party/slips";
import { useHallSound } from "../hall/sound";
import { Desk } from "./desk";
import { Opening } from "./opening";

/** The code in the address, if this browser holds both of that party's budgets. */
function partyFromAddress(): string | null {
  const code = window.location.hash.slice(1);
  return code && DEMO_SEATS.every((seat) => slips.find(code, seat)?.guest) ? code : null;
}

/** A whole party for one visitor. The code sits in the address, so a refresh carries on. */
export function DemoDesk() {
  const [code, setCode] = useState<string | null>(null);
  const sound = useHallSound();

  useEffect(() => setCode(partyFromAddress()), []);

  const play = useCallback((opened: string | null) => {
    window.history.replaceState(null, "", opened ? `#${opened}` : window.location.pathname);
    window.scrollTo(0, 0);
    setCode(opened);
  }, []);

  return code ? (
    <Desk code={code} sound={sound} onAgain={() => play(null)} />
  ) : (
    <Opening sound={sound} onOpen={play} />
  );
}
