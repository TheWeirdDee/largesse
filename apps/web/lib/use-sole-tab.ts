import { useCallback, useEffect, useRef, useState } from "react";

type Knock = { from: string; type: "knock" | "taken" | "takeover" };

const isKnock = (data: unknown): data is Knock =>
  typeof data === "object" && data !== null && "type" in data && "from" in data;

/**
 * Lets one tab at a time spray from a budget, because two tabs signing totals would overwrite each
 * other. The later tab is told, and may take over.
 */
export function useSoleTab(key: string | null): { duplicate: boolean; takeOver: () => void } {
  const [duplicate, setDuplicate] = useState(false);
  const wire = useRef<BroadcastChannel | null>(null);
  const holds = useRef(true);
  const [id] = useState(() => Math.random().toString(36).slice(2));

  useEffect(() => {
    if (key === null) return;
    const channel = new BroadcastChannel(`largesse.tab.${key}`);
    wire.current = channel;
    holds.current = true;
    channel.onmessage = ({ data }: MessageEvent<unknown>) => {
      if (!isKnock(data) || data.from === id) return;
      if (data.type === "knock") {
        if (holds.current) channel.postMessage({ from: id, type: "taken" } satisfies Knock);
      } else {
        holds.current = false;
        setDuplicate(true);
      }
    };
    channel.postMessage({ from: id, type: "knock" } satisfies Knock);
    return () => {
      channel.close();
      wire.current = null;
    };
  }, [key, id]);

  const takeOver = useCallback(() => {
    wire.current?.postMessage({ from: id, type: "takeover" } satisfies Knock);
    holds.current = true;
    setDuplicate(false);
  }, [id]);

  return { duplicate, takeOver };
}
