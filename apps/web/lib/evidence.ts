import evidence from "../../../docs/evidence.json";

/** One recorded run against testnet, kept whether or not it worked. */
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

/** One party played from start to finish on the deployed product. */
export interface LiveRun {
  id: string;
  date: string;
  what: string;
  guests: number;
  notes: number;
  total: string;
  settleMs: number;
  result: string;
  transactions: string[];
}

export interface Suite {
  name: string;
  tests: number;
  what: string;
  where: string;
  /** The day it last ran and passed. */
  day: string;
}

export interface Measurement {
  what: string;
  value: string;
  conditions: string;
}

export const runs: Run[] = evidence.runs;
/** Newest first. */
export const live: LiveRun[] = evidence.live;
export const phone: Run[] = evidence.phone;
/** When something here was last run. */
export const updated: string = evidence.at;
/** The suites that ran in one place. What a pretend ledger shows is never mixed with testnet. */
export const suitesIn = (where: "code" | "simulated" | "deployed" | "separate"): Suite[] =>
  evidence.suites.filter((suite) => suite.where === where);
export const speed: Measurement[] = evidence.speed;
export const pending: string[] = evidence.pending;

export const runById = (id: string): Run | null => runs.find((run) => run.id === id) ?? null;

export const seconds = (ms: number) => (ms / 1000).toFixed(1);

/** The party on the deployed product with the most guests. */
export const biggestParty = (): LiveRun | null =>
  live
    .filter(({ result }) => result === "pass")
    .reduce<LiveRun | null>((best, run) => (run.guests > (best?.guests ?? 0) ? run : best), null);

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
