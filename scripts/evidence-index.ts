/**
 * Writes docs/evidence/README.md: every recorded party with its contract, and every transaction that
 * opened, funded, settled or refunded it. The files give the parties, the party server gives the hashes.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { formatDollars, type WireParty } from "@largesse/core";

const RELAY = process.env.RELAY_URL ?? "https://relay-production-e4fe647a.up.railway.app";
const SITE = "https://web-production-d32b1011.up.railway.app";
const EXPLORER = "https://stellar.expert/explorer/testnet";
const folder = new URL("../docs/evidence/", import.meta.url);

const load = <T>(name: string): T => JSON.parse(readFileSync(new URL(name, folder), "utf8"));
const tx = (hash: string | null) => (hash ? `[${hash.slice(0, 8)}](${EXPLORER}/tx/${hash})` : "");
const contract = (address: string) =>
  `[${address.slice(0, 5)}…${address.slice(-5)}](${EXPLORER}/contract/${address})`;
const sum = (amounts: (string | null | undefined)[]) =>
  amounts.reduce((total, amount) => total + BigInt(amount ?? 0), 0n);

async function party(code: string): Promise<WireParty> {
  const response = await fetch(`${RELAY}/parties/${code}`);
  if (!response.ok) throw new Error(`The server answered ${response.status} for ${code}`);
  return JSON.parse(await response.text());
}

const recorded = readdirSync(new URL("live/", folder))
  .map((name) => load<{ at: string; code: string; what: string }>(`live/${name}`))
  .sort((a, b) => a.at.localeCompare(b.at));

const parties = [
  ...recorded.map(({ code, what }) => ({ code, what })),
  {
    code: "JT8PJQ",
    what: "One guest with a passkey, one with a wallet, and a celebrant with only a passkey.",
  },
  { code: "YR9RYB", what: "`pnpm demo`, run from a fresh clone by following the README." },
  { code: "3FCPXG", what: "The demo party in the README's pictures." },
];

const rows: string[] = [];
const funding: string[] = [];
for (const { code, what } of parties) {
  const found = await party(code);
  const { guests, settlement } = found;
  const deposited = sum(guests.map((guest) => guest.deposit));
  const paid = sum(guests.map((guest) => guest.paid));
  const returned = sum(guests.map((guest) => guest.returned));
  if (found.status !== "settled" || deposited !== paid + returned)
    throw new Error(`${code} isn't finished, or its sums don't add up`);
  rows.push(
    `| [${code}](${SITE}/app/r/${code}) | ${what} | ${guests.length} | ${formatDollars(deposited)} | ${formatDollars(paid)} | ${formatDollars(returned)} | ${contract(found.contract)} | ${tx(found.createHash)} | ${(settlement?.hashes ?? []).map(tx).join(", ")} |`,
  );
  funding.push(`| ${code} | ${guests.map((guest) => tx(guest.openHash)).join(", ")} |`);
}

interface Recovery {
  closeStartHash: string;
  refundHash: string;
}
interface Passkey {
  transactions: Record<"askWithoutUs" | "takeBackWithoutUs", { hash: string }>;
}
interface Asked {
  budgets: Record<string, { askHash: string }>;
}
interface Long {
  refunds: { name: string; hash: string }[];
}
const short = load<Recovery>("gate0/g06-recovery.json");
const passkey = load<Passkey>("passkey/experiment.json").transactions;
/** The three budgets that waited the real 12 hours, once they have their money. */
const long = existsSync(new URL("recovery/long-finish.json", folder))
  ? load<Long>("recovery/long-finish.json").refunds.map(({ name, hash }) => ({
      name,
      hash,
      askHash: load<Asked>("recovery/long-start.json").budgets[name]?.askHash,
    }))
  : [];
const recoveries = [
  ["A wallet, after a wait of a minute", short.closeStartHash, short.refundHash],
  [
    "A passkey, after a wait of a minute",
    passkey.askWithoutUs.hash,
    passkey.takeBackWithoutUs.hash,
  ],
  ...long.map(({ name, askHash, hash }) => [`The real 12 hours, "${name}"`, askHash, hash]),
].map(([what, ask = null, back = null]) => `| ${what} | ${tx(ask)} | ${tx(back)} |`);

const { totals } = load<{
  totals: { channel: string; amount: string; signature: string }[];
}>("totals/passkeys-host.json");
const example = totals[0];
if (!example) throw new Error("There is no signed total to show");

const longRow =
  long.length > 0
    ? "| [`recovery/`](recovery) | Three budgets taken back after the real 12 hours | `scripts/long-recovery.ts` |\n"
    : "";

const text = `# Evidence

Everything here happened on Stellar testnet with test dollars. \`scripts/evidence-index.ts\` writes this
page from the recorded files and the public registers. The [evidence page](${SITE}/evidence) shows the
same runs with a sentence about each, failures included.

## Parties

Each party code opens its register. "Created" is the transaction that made the party's contract.
"Returned" went back to the guests in the settlement or, where a guest left early, before it.

| Party | What it shows | Guests | Put in | Paid | Returned | Contract | Created | Settled in |
|---|---|---|---|---|---|---|---|---|
${rows.join("\n")}

For each party, put in equals paid plus returned. The script stops if it doesn't.

## Budgets funded

One transaction for each guest. It makes the budget's contract and pays the deposit in.

| Party | Funded in |
|---|---|
${funding.join("\n")}

## Money taken back without our server

| What | Asked in | Returned in |
|---|---|---|
${recoveries.join("\n")}

## A signed total

This is what a guest's phone signs with every note. It isn't secret: with it, anybody can make the
budget pay this much to its party, and nothing else.

\`\`\`json
${JSON.stringify(example, null, 2)}
\`\`\`

The amount is ${formatDollars(BigInt(example.amount))} in units of a ten millionth. [\`totals/\`](totals) has whole files of them.

## Check a party yourself

\`\`\`sh
pnpm install
cat docs/evidence/totals/passkeys-host.json | pnpm verify-party --code JT8PJQ
\`\`\`

[\`verified/\`](verified) has the output for four parties, one of them underpaid on purpose.
[What the check can and can't see](../verification.md).

## What is in each file

| File | What it holds | Written by |
|---|---|---|
| [\`live/\`](live) | Whole parties on the deployed server | \`scripts/live-party.ts\` |
| [\`gate0/\`](gate0) | The first experiments: opening, closing, batches, authority, ordinary payments | \`scripts/gate0\` |
| [\`passkey/\`](passkey) | Passkey accounts, and 12 of them in one settlement | \`scripts/passkey-experiment.ts\` |
${longRow}| [\`totals/\`](totals) | Totals signed by guests | Downloads from the site, and the scripts above |
| [\`verified/\`](verified) | What the independent check said | \`scripts/verify-party.ts\` |
| [\`probes.json\`](probes.json) | Attempts to cheat the deployed server | \`scripts/probe-relay.ts\` |
| [\`tests.json\`](tests.json) | Tests counted by running them | \`scripts/count-tests.ts\` |
| [\`settle-times.json\`](settle-times.json) | How long settlements took, and why | \`scripts/settle-times.ts\` |
| [\`web-speed.json\`](web-speed.json) | How fast the pages open on a slowed-down phone | \`apps/web/e2e/speed.e2e.ts\` |
| [\`crowd.json\`](crowd.json) | A full party on a laptop with a pretend ledger | \`apps/relay/test/crowd.ts\` |

[\`phone.json\`](phone.json) is the one party held with a real phone, read back from Stellar by \`scripts/phone-party.ts\`.
What to try next is in the [device checklist](../device-checklist.md). How the parts fit together is in the
[README](../../README.md#interactive-architecture), and what has to be trusted is in [security.md](../security.md).
`;

writeFileSync(new URL("README.md", folder), text);
console.log(`${parties.length} parties written to docs/evidence/README.md`);
