/**
 * Plays a whole party against a running relay, the way browsers do, then checks the outcome
 * against the ledger and not against what the relay says.
 *
 *   tsx live-party.ts <relay url> <origin> [options]
 *
 *   --guests <n>    how many guests (2)
 *   --own           a hosted party where every guest brings a new wallet, instead of a demo
 *   --together      all guests spray at the same time, instead of one after another
 *   --restart       stop halfway until someone has restarted the server, then carry on
 *   --record <id>   keep the result in docs/evidence/live, with --what "<sentence>"
 */
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import {
  bytesToHex,
  dollars,
  formatDollars,
  type NetworkReply,
  type NoteValue,
  readBudgets,
  signCommitment,
  type WireParty,
} from "@largesse/core";
import { Keypair, rpc } from "@stellar/stellar-sdk";
import { DEPOSIT, ownBudget, publicHex, RelayClient, type Tab } from "./lib/relay.js";
import { percentile } from "./lib/report.js";

const { positionals, values: options } = parseArgs({
  allowPositionals: true,
  options: {
    guests: { type: "string", default: "2" },
    own: { type: "boolean", default: false },
    together: { type: "boolean", default: false },
    restart: { type: "boolean", default: false },
    record: { type: "string" },
    what: { type: "string" },
  },
});
const [url, origin] = positionals;
if (!url || !origin) throw new Error("Usage: live-party.ts <relay url> <origin> [options]");
const count = Number(options.guests);

const NOTES: NoteValue[] = [5, 20, 1, 5, 5, 1, 20, 1, 5, 1];
/** Opening budgets a few at a time keeps the public testnet server from turning us away. */
const AT_ONCE = 4;
/** About how fast a thumb flicks. */
const BETWEEN_NOTES_MS = 350;

const relay = new RelayClient(url, origin);
const hostToken = randomBytes(32).toString("hex");
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const timed = async <T>(work: () => Promise<T>): Promise<[T, number]> => {
  const started = performance.now();
  const result = await work();
  return [result, Math.round(performance.now() - started)];
};

interface Guest {
  i: number;
  id: string;
  channel: string;
  phone: Tab;
  total: bigint;
  sign: (total: bigint) => string;
}

const network = await relay.call<NetworkReply>("/network");
const [{ code }, startMs] = await timed(() =>
  options.own
    ? relay.call<{ code: string }>("/parties", {
        name: "Test party with real wallets",
        celebrantName: "Test celebrant",
        celebrantAddress: network.testCelebrant,
        hostName: "Largesse test script",
        date: null,
        token: hostToken,
      })
    : relay.call<{ code: string }>("/demo", { token: hostToken }),
);
const { contract } = await relay.call<WireParty>(`/parties/${code}`);
console.log("party", code, `${startMs} ms`);

let hall = await relay.connect(code);
const joinTimes: number[] = [];
const ackTimes: number[] = [];
const hallTimes: number[] = [];

async function join(i: number): Promise<Guest> {
  const key = Keypair.random();
  const commitmentKey = publicHex(key);
  const [{ id, channel, sign }, ms] = await timed(async () => {
    const opened = options.own
      ? await ownBudget(relay, network, contract, commitmentKey, DEPOSIT)
      : await relay.call<{ channel: string; hash: string }>(`/parties/${code}/demo-budget`, {
          commitmentKey,
        });
    const signer = (total: bigint) =>
      bytesToHex(signCommitment(key, network.passphrase, opened.channel, total));
    const joined = await relay.call<{ id: string }>(`/parties/${code}/guests`, {
      channel: opened.channel,
      name: `Guest ${i + 1}`,
      place: null,
      openHash: opened.hash,
      signature: signer(0n),
    });
    return { id: joined.id, channel: opened.channel, sign: signer };
  });
  joinTimes.push(ms);
  return { i, id, channel, sign, phone: await relay.connect(code), total: 0n };
}

const guests: Guest[] = [];
while (guests.length < count) {
  const size = Math.min(AT_ONCE, count - guests.length);
  const from = guests.length;
  guests.push(...(await Promise.all(Array.from({ length: size }, (_, i) => join(from + i)))));
  console.log("joined", guests.length);
}

async function flick(guest: Guest, note: NoteValue) {
  const total = String(guest.total + dollars(BigInt(note)));
  const started = performance.now();
  const landed = hall
    .until((m) => m.t === "spray" && m.spray.guest === guest.id && m.spray.total === total)
    .then(() => hallTimes.push(performance.now() - started));
  const accepted = guest.phone.until((m) => {
    if (m.t === "refused") throw new Error(`Refused: ${m.reason}`);
    return m.t === "ack" && m.channel === guest.channel && m.total === total;
  });
  guest.phone.socket.send(
    JSON.stringify({
      t: "spray",
      channel: guest.channel,
      note,
      total,
      signature: guest.sign(BigInt(total)),
    }),
  );
  await accepted;
  ackTimes.push(performance.now() - started);
  await landed;
  guest.total = BigInt(total);
}

/** The last guest of a bigger party never sprays, so a budget that goes back whole is covered. */
const notesOf = ({ i }: Guest) =>
  count > 2 && i === count - 1 ? [] : NOTES.slice(0, NOTES.length - (i % 3));

async function spray(part: (notes: NoteValue[]) => NoteValue[]) {
  const one = async (guest: Guest) => {
    for (const note of part(notesOf(guest))) {
      await flick(guest, note);
      if (options.together) await sleep(BETWEEN_NOTES_MS * (0.5 + Math.random()));
    }
  };
  if (options.together) await Promise.all(guests.map(one));
  else for (const guest of guests) await one(guest);
}

let kept: boolean | null = null;
if (options.restart) {
  await spray((notes) => notes.slice(0, 5));
  console.log("RESTART THE SERVER NOW");
  await relay.throughRestart();
  const after = await relay.call<WireParty>(`/parties/${code}`);
  kept = guests.every(
    ({ id, total }) => after.guests.find((guest) => guest.id === id)?.sprayed === String(total),
  );
  console.log("back, with every total kept:", kept);
  hall = await relay.connect(code);
  for (const guest of guests) guest.phone = await relay.connect(code);
  await spray((notes) => notes.slice(5));
} else {
  await spray((notes) => notes);
}
const sprayed = guests.reduce((sum, { total }) => sum + total, 0n);
console.log("sprayed", formatDollars(sprayed), "ack median", percentile(ackTimes, 0.5).toFixed(1));

const over = hall.until(
  (m) => m.t === "party" && (m.party.status === "settled" || m.party.status === "partial"),
);
const [, settleMs] = await timed(async () => {
  await relay.call(`/parties/${code}`, { do: "end" }, hostToken);
  await over;
});
const party = await relay.call<WireParty>(`/parties/${code}`);
for (const { phone } of guests) phone.socket.close();
hall.socket.close();

const { budgets } = await readBudgets(
  new rpc.Server(network.rpcUrl),
  network.token,
  guests.map(({ channel }) => channel),
);
const checks = guests.map((guest) => {
  const onLedger = budgets.get(guest.channel);
  const shown = party.guests.find(({ channel }) => channel === guest.channel);
  return (
    onLedger?.withdrawn === guest.total &&
    onLedger.balance === 0n &&
    shown?.paid === String(guest.total)
  );
});
const pass =
  party.status === "settled" &&
  party.settlement?.paid === String(sprayed) &&
  checks.every(Boolean) &&
  kept !== false;

const result = {
  id: options.record ?? "unrecorded",
  at: new Date().toISOString(),
  what: options.what,
  relay: url,
  pass,
  code,
  status: party.status,
  ownWallets: options.own,
  sprayedTogether: options.together,
  keptThroughRestart: kept,
  guests: guests.length,
  notes: ackTimes.length,
  sprayed: sprayed.toString(),
  paid: party.settlement?.paid,
  contract: party.contract,
  transactions: party.settlement?.hashes,
  budgetTransactions: party.guests.map(({ openHash }) => openHash),
  milliseconds: {
    start: startMs,
    join: joinTimes,
    accepted: { median: percentile(ackTimes, 0.5), p95: percentile(ackTimes, 0.95) },
    hall: { median: percentile(hallTimes, 0.5), p95: percentile(hallTimes, 0.95) },
    settle: settleMs,
  },
};
const explorer = (hash: string) => `https://stellar.expert/explorer/testnet/tx/${hash}`;
for (const { name, sprayed: total, returned, openHash } of party.guests) {
  console.log(
    `${name} sprayed ${formatDollars(BigInt(total))}, ${formatDollars(BigInt(returned ?? 0))} went back`,
  );
  if (openHash) console.log(`  budget opened   ${explorer(openHash)}`);
}
console.log(
  `celebrant paid ${formatDollars(BigInt(party.settlement?.paid ?? 0))} in ${settleMs} ms`,
);
for (const hash of party.settlement?.hashes ?? [])
  console.log(`  settlement      ${explorer(hash)}`);
console.log(pass ? "PASS: the ledger agrees with every total" : "FAIL: the ledger doesn't agree");
if (options.record) {
  const folder = new URL("../docs/evidence/live/", import.meta.url);
  mkdirSync(folder, { recursive: true });
  writeFileSync(new URL(`${options.record}.json`, folder), `${JSON.stringify(result, null, 2)}\n`);
}
process.exitCode = pass ? 0 : 1;
