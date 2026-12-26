import evidence from "../../../docs/evidence.json";

export interface Run {
  id: string;
  date: string;
  kind: string;
  what: string;
  channels: number | null;
  total: string | null;
  openMs: number | null;
  settleMs: number | null;
  result: string;
  transactions: { label: string; hash: string }[];
}

export const runs: Run[] = evidence.runs;

export const seconds = (ms: number) => (ms / 1000).toFixed(1);

/** The biggest recorded settlement that went through, for the front page. */
export function biggestBatch(): { guests: number; seconds: string; hash: string } | null {
  let best: Run | null = null;
  for (const run of runs) {
    if (run.kind !== "batch" || run.result !== "pass") continue;
    if ((run.channels ?? 0) > (best?.channels ?? 0)) best = run;
  }
  const hash = best?.transactions[0]?.hash;
  if (!best || best.channels === null || best.settleMs === null || !hash) return null;
  return { guests: best.channels, seconds: seconds(best.settleMs), hash };
}
