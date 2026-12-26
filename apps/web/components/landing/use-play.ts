import { dollars } from "@largesse/core/money";
import { useCallback, useRef, useState } from "react";
import type { Shower, ShowerSource } from "@/components/rain";
import type { Release } from "@/lib/flick";
import type { Denomination } from "@/lib/notes";

export interface Play {
  source: ShowerSource;
  /** What the visitor threw on this page. No money is involved. */
  sprayed: bigint;
  count: number;
  last: Denomination | null;
  flick: (denomination: Denomination, release: Release) => void;
  show: (note: Shower) => void;
  reset: () => void;
}

/** Practice spraying for the front page. Everything stays in this browser tab. */
export function usePlay(name: string): Play {
  const listeners = useRef(new Set<(note: Shower) => void>());
  const [state, setState] = useState({ sprayed: 0n, count: 0, last: null as Denomination | null });

  const source = useCallback<ShowerSource>((listener) => {
    listeners.current.add(listener);
    return () => listeners.current.delete(listener);
  }, []);

  const show = useCallback((note: Shower) => {
    for (const listener of listeners.current) listener(note);
  }, []);

  const flick = useCallback(
    (denomination: Denomination, release: Release) => {
      setState((before) => ({
        sprayed: before.sprayed + dollars(BigInt(denomination)),
        count: before.count + 1,
        last: denomination,
      }));
      show({ ...release, denomination, name });
    },
    [show, name],
  );

  const reset = useCallback(() => setState({ sprayed: 0n, count: 0, last: null }), []);
  return { source, ...state, flick, show, reset };
}
