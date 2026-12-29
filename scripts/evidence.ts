/** Rebuilds docs/evidence.json from the recorded script output. No number here is typed by hand. */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { formatAmount } from "@largesse/core";

const root = new URL("../docs/", import.meta.url);

interface Link {
  label: string;
  hash: string;
}

interface Run {
  id: string;
  date: string;
  kind: "lifecycle" | "batch" | "failure" | "baseline";
  what: string;
  channels: number | null;
  total: string | null;
  openMs: number | null;
  settleMs: number | null;
  result: "pass" | "refused" | "fail";
  transactions: Link[];
}

interface Checked {
  explorer: string;
}

interface Batch {
  startedAt: string;
  runs: { size: number; settled: boolean; closeHash: string; closeMs?: number; paid?: string }[];
}

const load = <T>(name: string): T =>
  JSON.parse(readFileSync(new URL(`evidence/gate0/${name}.json`, root), "utf8"));

const open = load<{ startedAt: string; openHash: string; openMs: number }>("g04-channel");
const commitments = load<{
  startedAt: string;
  closeHash: string;
  closeMs: number;
  paid: string;
  adversarial: { stale: { hash: string } };
}>("g05-commitments");
const authority = load<{
  startedAt: string;
  guestClosesWithOldCommitment: { hash: string };
  settlerClosesWithBadItems: { hash: string; celebrantGained: string };
}>("g06-authority");
const recovery = load<{
  startedAt: string;
  closeStartHash: string;
  refundHash: string;
  returned: string;
}>("g06-recovery");
/** Three budgets that waited the real 12 hours. No party server ever heard of them. */
const long: {
  at: string;
  pass: boolean;
  refunds: { name: string; hash: string; returned: string }[];
} = JSON.parse(readFileSync(new URL("evidence/recovery/long-finish.json", root), "utf8"));
const stale: { at: string; collected: string; budgets: object[]; transactions: Checked[] } =
  JSON.parse(readFileSync(new URL("evidence/verified/stale.json", root), "utf8"));
/** A passkey guest and a wallet guest in one settlement, on the deployed version. */
const mixed: { at: string; collected: string; budgets: object[]; transactions: Checked[] } =
  JSON.parse(readFileSync(new URL("evidence/verified/JT8PJQ.json", root), "utf8"));
const baseline = load<{
  startedAt: string;
  medianConfirmMs: number;
  transfers: { hash: string }[];
}>("g09-baseline");

interface Passkeys {
  at: string;
  amounts: { sprayed: string };
  transactions: Record<
    "openBudget" | "settle" | "askWithoutUs" | "takeBackWithoutUs",
    { hash: string; confirmMs: number }
  >;
}
interface PasskeyBatch {
  at: string;
  guests: number;
  paid: string;
  settle: { hash: string; confirmMs: number };
}
const passkeys: Passkeys = JSON.parse(
  readFileSync(new URL("evidence/passkey/experiment.json", root), "utf8"),
);
const passkeyBatch: PasskeyBatch = JSON.parse(
  readFileSync(new URL("evidence/passkey/batch.json", root), "utf8"),
);

const batches = [load<Batch>("g06-batch"), load<Batch>("g06-batch-limit")].flatMap(
  ({ startedAt, runs }) => runs.map((run) => ({ ...run, startedAt })),
);

const none = { channels: null, total: null, openMs: null, settleMs: null };

const runs: Run[] = [
  {
    ...none,
    id: "open",
    date: open.startedAt,
    kind: "lifecycle",
    what: "A guest's $20 budget opens in one transaction.",
    channels: 1,
    openMs: open.openMs,
    result: "pass",
    transactions: [{ label: "Open", hash: open.openHash }],
  },
  {
    ...none,
    id: "close",
    date: commitments.startedAt,
    kind: "lifecycle",
    what: "A guest signs $1, $3 and $7 from a $20 budget. Closing it pays $7 and returns $13 in the same transaction.",
    channels: 1,
    total: commitments.paid,
    settleMs: commitments.closeMs,
    result: "pass",
    transactions: [{ label: "Close", hash: commitments.closeHash }],
  },
  ...batches
    .sort((a, b) => a.size - b.size)
    .map((run): Run => {
      const guests = run.size === 1 ? "1 budget" : `${run.size} budgets`;
      return {
        ...none,
        id: `batch-${run.size}`,
        date: run.startedAt,
        kind: "batch",
        what: run.settled
          ? `The party contract closes ${guests} in one transaction and pays the celebrant.`
          : `${guests} in one transaction is over the network's limit. The whole transaction was rejected and no money moved.`,
        channels: run.size,
        total: run.paid ?? null,
        settleMs: run.closeMs ?? null,
        result: run.settled ? "pass" : "fail",
        transactions: [{ label: run.settled ? "Settlement" : "Rejected", hash: run.closeHash }],
      };
    }),
  {
    ...none,
    id: "passkey",
    date: passkeys.at,
    kind: "lifecycle",
    what: "A guest and a celebrant who have a passkey and no wallet. We pay the fees. The settlement pays the celebrant and returns the rest to the guest's passkey account. A software passkey was used, not a phone.",
    channels: 1,
    total: passkeys.amounts.sprayed,
    openMs: passkeys.transactions.openBudget.confirmMs,
    settleMs: passkeys.transactions.settle.confirmMs,
    result: "pass",
    transactions: [
      { label: "Open", hash: passkeys.transactions.openBudget.hash },
      { label: "Settlement", hash: passkeys.transactions.settle.hash },
    ],
  },
  {
    ...none,
    id: "mixed",
    date: mixed.at,
    kind: "lifecycle",
    what: "A guest with a passkey and a guest with a wallet at one party on the deployed site, JT8PJQ. One settlement pays both to a celebrant who has only a passkey.",
    channels: mixed.budgets.length,
    total: formatAmount(BigInt(mixed.collected)),
    result: "pass",
    transactions: mixed.transactions
      .slice(-1)
      .map(({ explorer }) => ({ label: "Settlement", hash: explorer.split("/").at(-1) ?? "" })),
  },
  {
    ...none,
    id: "passkey-recovery",
    date: passkeys.at,
    kind: "failure",
    what: "Largesse goes away. A guest takes a second budget back with nothing but the passkey, after a short waiting period.",
    channels: 1,
    result: "pass",
    transactions: [
      { label: "Start", hash: passkeys.transactions.askWithoutUs.hash },
      { label: "Refund", hash: passkeys.transactions.takeBackWithoutUs.hash },
    ],
  },
  {
    ...none,
    id: "passkey-batch",
    date: passkeyBatch.at,
    kind: "batch",
    what: `The party contract closes ${passkeyBatch.guests} budgets of guests with passkeys in one transaction.`,
    channels: passkeyBatch.guests,
    total: passkeyBatch.paid.replace("$", ""),
    settleMs: passkeyBatch.settle.confirmMs,
    result: "pass",
    transactions: [{ label: "Settlement", hash: passkeyBatch.settle.hash }],
  },
  {
    ...none,
    id: "stale",
    date: commitments.startedAt,
    kind: "failure",
    what: "An old $3 total is sent after $7 was already paid. The transaction goes through and pays nothing more.",
    channels: 1,
    result: "pass",
    transactions: [{ label: "Attempt", hash: commitments.adversarial.stale.hash }],
  },
  {
    ...none,
    id: "guest-close",
    date: authority.startedAt,
    kind: "failure",
    what: "A guest tries to close the party early with an old, smaller total.",
    channels: 1,
    result: "refused",
    transactions: [{ label: "Attempt", hash: authority.guestClosesWithOldCommitment.hash }],
  },
  {
    ...none,
    id: "underpaid",
    date: stale.at,
    kind: "failure",
    what: "A party's own settler closes a budget with $25 when its guest had signed $37. We did this on purpose, with a throwaway party. The contract can't prevent it. Our check of the signed totals names the missing $12.",
    channels: stale.budgets.length,
    total: formatAmount(BigInt(stale.collected)),
    result: "fail",
    transactions: stale.transactions
      .slice(-1)
      .map(({ explorer }) => ({ label: "Settlement", hash: explorer.split("/").at(-1) ?? "" })),
  },
  {
    ...none,
    id: "bad-items",
    date: authority.startedAt,
    kind: "failure",
    what: "A settlement includes two bad entries. They are skipped and the good one is still paid.",
    total: authority.settlerClosesWithBadItems.celebrantGained,
    result: "pass",
    transactions: [{ label: "Settlement", hash: authority.settlerClosesWithBadItems.hash }],
  },
  {
    ...none,
    id: "recovery",
    date: recovery.startedAt,
    kind: "failure",
    what: "Largesse goes away. The guest's own wallet pulls the full $20 back after a short waiting period.",
    channels: 1,
    result: "pass",
    transactions: [
      { label: "Start", hash: recovery.closeStartHash },
      { label: "Refund", hash: recovery.refundHash },
    ],
  },
  {
    ...none,
    id: "long-recovery",
    date: long.at,
    kind: "failure",
    what: `The real waiting period of about 12 hours, for a party our server never knew. The guest's wallet takes back what is left of ${long.refunds.length} budgets of $50: ${long.refunds.map(({ returned }) => returned).join(", ")}. In the first one nobody had kept the signed total, so the celebrant got nothing from it.`,
    channels: long.refunds.length,
    result: long.pass ? "pass" : "fail",
    transactions: long.refunds.map(({ name, hash }) => ({ label: `Refund, ${name}`, hash })),
  },
  {
    ...none,
    id: "baseline",
    date: baseline.startedAt,
    kind: "baseline",
    what: `${baseline.transfers.length} ordinary payments, one after another, for comparison. The time is the median wait for one payment.`,
    settleMs: baseline.medianConfirmMs,
    result: "pass",
    transactions: baseline.transfers.slice(0, 1).map(({ hash }) => ({ label: "First", hash })),
  },
];

interface LiveParty {
  id: string;
  at: string;
  what?: string;
  pass: boolean;
  guests: number;
  notes: number;
  received: string;
  transactions: string[];
  milliseconds: {
    join: number[];
    accepted: { median: number; p95: number };
    hall: { median: number; p95: number };
    settle: number;
  };
}

const liveFolder = new URL("evidence/live/", root);
const parties: LiveParty[] = existsSync(liveFolder)
  ? readdirSync(liveFolder)
      .filter((name) => name.endsWith(".json"))
      .map((name) => JSON.parse(readFileSync(new URL(name, liveFolder), "utf8")))
      .sort((a: LiveParty, b: LiveParty) => b.at.localeCompare(a.at))
  : [];

const live = parties.map((party) => ({
  id: party.id,
  date: party.at,
  what: party.what ?? "A whole party on the deployed server, from the first budget to the payout.",
  guests: party.guests,
  notes: party.notes,
  total: party.received,
  settleMs: party.milliseconds.settle,
  result: party.pass ? "pass" : "fail",
  transactions: party.transactions,
}));

interface Recorded {
  at: string;
  suites: { name: string; where: string; tests: number; what: string; day: string }[];
  speed: { what: string; value: string; conditions: string }[];
}
const recordedAt = new URL("evidence/tests.json", root);
const recorded: Recorded = existsSync(recordedAt)
  ? JSON.parse(readFileSync(recordedAt, "utf8"))
  : { at: "", suites: [], speed: [] };

/** The one party held with a real phone, read back from Stellar by phone-party.ts. */
const held: {
  at: string;
  deposit: string;
  sprayed: string;
  returned: string;
  transactions: { funded: string; settled: string };
} = JSON.parse(readFileSync(new URL("evidence/phone.json", root), "utf8"));
const phone: Run[] = [
  {
    ...none,
    id: "phone",
    date: held.at,
    kind: "lifecycle",
    what: `The project's owner was a guest on an iPhone, in Safari, on mobile data, with the xBull wallet. They put in $${Number(held.deposit)}, went offline and came back, sprayed $${Number(held.sprayed)} and got $${Number(held.returned)} back. That was an earlier version, before passkeys.`,
    channels: 1,
    total: held.sprayed,
    result: "pass",
    transactions: [
      { label: "Budget", hash: held.transactions.funded },
      { label: "Settlement", hash: held.transactions.settled },
    ],
  },
];

/** Things nobody has run yet. Delete a line only when there is a record of it above. */
const pending = [
  "A passkey on a real phone. Ours was made by software in a desktop browser",
  "Any of this on an Android phone. One party was held on an iPhone, with the xBull wallet",
  "The latest version on a real phone. The iPhone tried an earlier one, on 27 December",
  "Flick speed on real phones, on mobile data",
  "Funding a budget from a phone with Albedo",
  "Settling or taking back a budget of ours that Stellar has archived. None is old enough yet",
  "A security audit of either contract",
];

const evidence = { runs, live, phone, ...recorded, pending };
writeFileSync(new URL("evidence.json", root), `${JSON.stringify(evidence, null, 2)}\n`);
console.log(`${runs.length} runs and ${live.length} live parties written to docs/evidence.json`);
