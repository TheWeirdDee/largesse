import { useEffect, useState } from "react";
import type { PadStatus } from "@/components/spray-pad";
import type { Flicking } from "./use-party";

/** The one word under the notes: sending, landed, or waiting for the connection. */
export function usePadStatus({ pending, landed }: Flicking, connected: boolean): PadStatus {
  const [fresh, setFresh] = useState(false);

  useEffect(() => {
    if (landed === 0) return;
    setFresh(true);
    const timer = setTimeout(() => setFresh(false), 1800);
    return () => clearTimeout(timer);
  }, [landed]);

  if (pending > 0n && !connected) return "waiting";
  if (fresh) return "landed";
  return pending > 0n ? "sending" : "idle";
}
