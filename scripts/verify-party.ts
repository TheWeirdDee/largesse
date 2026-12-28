/**
 * Checks a party without trusting anybody at Largesse: from the totals its guests signed, and from
 * what public Stellar servers say. It needs no key and sends nothing.
 *
 *   cat <signed totals file> [more files] | pnpm verify-party
 *
 *   --party <C...>     the party contract, when there is no file to name it
 *   --roster <C...,C...>   budgets you know were at the party
 *   --code <code>      also compare with the register on the party server, which is asked nothing
 *                      else. RELAY_URL picks another server
 *   --json             print the result for a program
 *
 * It ends with 0 when everything is proven or can still be collected, 1 when something is wrong, and
 * 2 when nothing is shown to be wrong but not everything could be proven, or the records disagree. 3 means that it couldn't check at all,
 * which says nothing about the party. docs/verification.md says what each finding means and what no
 * check can see.
 */
import { text } from "node:stream/consumers";
import { parseArgs } from "node:util";
import {
  bytesToHex,
  formatDollars,
  readBudgets,
  type SignedTotals,
  type WireParty,
} from "@largesse/core";
import { auditParty } from "@largesse/core/audit";
import { StrKey } from "@stellar/stellar-sdk";
import { artifact, wasmHash } from "./lib/channel.js";
import { budgetsOpenedFor, memoryStart, movementsOf, readParty } from "./lib/history.js";
import { token } from "./lib/party.js";
import { EXPLORER, HORIZON_URL, PASSPHRASE, server } from "./lib/stellar.js";

process.on("uncaughtException", (error) => {
  console.error(`Couldn't check this party. ${error.message}`);
  process.exit(3);
});

const RELAY = process.env.RELAY_URL ?? "https://relay-production-e4fe647a.up.railway.app";
const { values } = parseArgs({
  options: {
    party: { type: "string" },
    roster: { type: "string", default: "" },
    code: { type: "string" },
    json: { type: "boolean", default: false },
  },
});

/** Several files on one stream, one after the other. */
function filesIn(stream: string): SignedTotals[] {
  const files: SignedTotals[] = [];
  let [depth, start] = [0, 0];
  for (let i = 0; i < stream.length; i++) {
    if (stream[i] === "{" && depth++ === 0) start = i;
    if (stream[i] === "}" && --depth === 0) files.push(JSON.parse(stream.slice(start, i + 1)));
  }
  if (depth !== 0) throw new Error("A file of totals is cut off");
  return files;
}

const totals = process.stdin.isTTY ? [] : filesIn(await text(process.stdin));
let register: WireParty | null = null;
if (values.code) {
  if (!/^[A-Z0-9]{6}$/.test(values.code))
    throw new Error("A party code has six letters and digits");
  const reply = await fetch(`${RELAY}/parties/${values.code}`);
  if (!reply.ok) throw new Error("The party server doesn't have this party");
  register = JSON.parse(await reply.text());
}
const party = values.party ?? totals[0]?.party ?? register?.contract;
if (!party) throw new Error("Give a file of signed totals, --party or --code");
if (register && register.contract !== party) {
  throw new Error("The register is about another party");
}

// The files and the register come from others, and what they say is asked about and printed.
const named = [
  party,
  ...totals.flatMap((file) => [file.party, ...file.totals.map(({ channel }) => channel)]),
  ...(register?.guests.map(({ channel }) => channel) ?? []),
  ...values.roster.split(",").filter(Boolean),
];
if (!named.every((one) => StrKey.isValidContract(one))) {
  throw new Error("The evidence names something that isn't a contract address");
}

const expected = {
  network: PASSPHRASE,
  token: token(),
  partyWasm: bytesToHex(wasmHash(artifact("party"))),
  channelWasm: bytesToHex(wasmHash(artifact("channel"))),
};
const from = await memoryStart();
const opened = await budgetsOpenedFor(party, from);
const roster = [...new Set([...opened, ...values.roster.split(",").filter(Boolean)])];
const channels = [
  ...new Set([
    ...roster,
    ...totals.flatMap((file) => file.totals.map(({ channel }) => channel)),
    ...(register?.guests.map(({ channel }) => channel) ?? []),
  ]),
];
const known = [
  ...(register?.guests.flatMap(({ openHash, settlementHash }) => [openHash, settlementHash]) ?? []),
  ...(register?.settlement?.hashes ?? []),
].filter((hash): hash is string => hash !== null && /^[0-9a-f]{64}$/.test(hash));

const [contract, movements, { budgets, balances }] = await Promise.all([
  readParty(party),
  movementsOf(expected.token, [party, ...channels], known, from),
  readBudgets(server, expected.token, [...channels, party]),
]);
/** Without a single transfer a contract has no balance to show, and that is nothing. */
const isUntouched = !movements.some((one) => one.to === party);
const verdict = auditParty({
  expected,
  party,
  contract,
  totals,
  roster,
  budgets,
  held: balances.get(party) ?? (isUntouched ? 0n : null),
  movements,
  register,
});

const links = (hash: string) => ({
  explorer: `${EXPLORER}/tx/${hash}`,
  horizon: `${HORIZON_URL}/transactions/${hash}/operations`,
});
const hashes = [...new Set(movements.map(({ hash }) => hash))];

if (values.json) {
  const at = new Date().toISOString();
  const result = { at, party, contract, ...verdict, transactions: hashes.map(links) };
  console.log(JSON.stringify(result, (_, one) => (typeof one === "bigint" ? String(one) : one), 2));
} else {
  const money = (amount: bigint | null) => (amount === null ? "?" : formatDollars(amount));
  // Checked above. Taken out once more here, so that nothing but an address can ever be printed.
  console.log(`Party contract  ${party.replace(/[^A-Z2-7]/g, "")}`);
  console.log(`Pays only       ${contract?.celebrant ?? "?"}`);
  console.log(
    `Compared        ${totals.length} files of totals, ${opened.length} budgets found on the ledger, ${register ? "the register" : "no register"}\n`,
  );
  console.table(
    verdict.budgets.map((one) => ({
      budget: `${one.channel.slice(0, 5)}…${one.channel.slice(-4)}`,
      "paid in": money(one.deposited),
      signed: money(one.signed),
      collected: money(one.collected),
      returned: money(one.returned),
      "still there": money(one.remaining),
    })),
  );
  console.log(
    `Collected ${money(verdict.collected)}, reached the celebrant`,
    money(verdict.received),
  );
  for (const { level, channel, text: what } of verdict.findings) {
    console.log(`${level.toUpperCase().padEnd(12)}${channel ?? "party"}\n            ${what}`);
  }
  console.log("\nTransactions");
  for (const { explorer, horizon } of hashes.map(links)) console.log(`  ${explorer}\n  ${horizon}`);
  console.log(
    `\n${
      {
        verified: "VERIFIED against the totals handed over.",
        outstanding: "NOTHING WRONG, but some money hasn't reached its owner yet.",
        disputed:
          "THE RECORDS DISAGREE. A guest signed for more than was used, and nothing here shows whether the server had accepted it.",
        incomplete: "NOTHING WRONG FOUND, but not everything could be proven.",
        wrong: "SOMETHING IS WRONG.",
      }[verdict.outcome]
    }`,
  );
  console.log(
    "A signed total proves what its guest signed, and not that the party server accepted it.",
  );
  console.log(
    "A newer total that nobody handed over can't show up here. Neither can a guest that no list names.",
  );
}
process.exitCode = { verified: 0, outstanding: 0, incomplete: 2, disputed: 2, wrong: 1 }[
  verdict.outcome
];
