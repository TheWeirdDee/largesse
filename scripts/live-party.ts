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
 *   --without-us    with --own: before the party ends, a guest pays the celebrant from the signed
 *                   totals the host downloaded. The server only has the refunds left to do
 *   --bounce        with --own: one wallet drops the dollar, so its refund bounces. Then it takes the
 *                   dollar again and the party is settled for good
 *   --mixed         with --own and 3 guests or more: one guest's refund and the celebrant's payout
 *                   bounce in the same settlement. The celebrant's account is mended first, then
 *                   the guest takes the refund out of the contract alone. With --restart the server
 *                   restarts while both are waiting
 *   --leave         with --own and 3 guests or more: one guest starts taking the budget back while the
 *                   party goes on. The server has to notice, settle that budget alone and let the
 *                   others go on spraying
 *   --again         with --own: once the party is settled, everybody asks for it again. The host
 *                   repeats the request, the same transactions are sent again, and a guest collects
 *                   the signed totals once more. No account may have changed
 *   --record <id>   keep the result in docs/evidence/live, with --what "<sentence>", and the totals
 *                   the host can download in docs/evidence/totals
 */
import { randomBytes, randomInt } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import {
  type AccountReply,
  type BudgetReply,
  bytesToHex,
  dollars,
  formatDollars,
  type NetworkReply,
  type NoteValue,
  readBudgets,
  type SignedTotals,
  signCommitment,
  type WireParty,
} from "@largesse/core";
import { Keypair, rpc } from "@stellar/stellar-sdk";
import { askAgain } from "./lib/again.js";
import {
  DEPOSIT,
  dropDollar,
  holdDollar,
  newWallet,
  ownBudget,
  publicHex,
  RelayClient,
  type Tab,
} from "./lib/relay.js";
import { percentile } from "./lib/report.js";
import { invoke, submitContract } from "./lib/stellar.js";
import { checkTotals, payCelebrant } from "./lib/totals.js";

const { positionals, values: options } = parseArgs({
  allowPositionals: true,
  options: {
    guests: { type: "string", default: "2" },
    own: { type: "boolean", default: false },
    together: { type: "boolean", default: false },
    restart: { type: "boolean", default: false },
    bounce: { type: "boolean", default: false },
    "without-us": { type: "boolean", default: false },
    mixed: { type: "boolean", default: false },
    again: { type: "boolean", default: false },
    leave: { type: "boolean", default: false },
    record: { type: "string" },
    what: { type: "string" },
  },
});
const [url, origin] = positionals;
if (!url || !origin) throw new Error("Usage: live-party.ts <relay url> <origin> [options]");
const { bounce, mixed, again, leave } = options;
if ((bounce || options["without-us"] || mixed || again || leave) && !options.own) {
  throw new Error("--bounce, --without-us, --mixed, --again and --leave need --own");
}
const count = Number(options.guests);
if (leave && count < 3) throw new Error("--leave needs 3 guests");
if (options.mixed && (count < 3 || options.bounce)) {
  throw new Error("--mixed needs 3 guests, and does what --bounce does by itself");
}
/** The server looks at unfinished parties again every five minutes. */
const NOTICED_WITHIN_MS = 11 * 60_000;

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
  /** Null when Largesse paid for the budget. */
  wallet: Keypair | null;
  phone: Tab;
  total: bigint;
  sign: (total: bigint) => string;
}

const network = await relay.call<NetworkReply>("/network");
/** Only when the celebrant's account has to be the script's own. Otherwise the server's. */
const celebrant = options.mixed || options.again ? await newWallet(relay, network) : null;
/** The celebrant when the payout is made to bounce. */
const payee = options.mixed ? celebrant : null;
const [{ code }, startMs] = await timed(() =>
  options.own
    ? relay.call<{ code: string }>("/parties", {
        name: "Test party with real wallets",
        celebrantName: "Test celebrant",
        celebrantAddress: celebrant?.publicKey() ?? network.testCelebrant,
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
  const [{ id, channel, sign, wallet }, ms] = await timed(async () => {
    const opened = options.own
      ? await ownBudget(relay, network, contract, commitmentKey, DEPOSIT)
      : {
          ...(await relay.call<BudgetReply>(`/parties/${code}/demo-budget`, { commitmentKey })),
          wallet: null,
        };
    const signer = (total: bigint) =>
      bytesToHex(signCommitment(key, network.passphrase, opened.channel, total));
    const joined = await relay.call<{ id: string }>(`/parties/${code}/guests`, {
      channel: opened.channel,
      name: `Guest ${i + 1}`,
      place: null,
      openHash: opened.hash,
      signature: signer(0n),
    });
    return { id: joined.id, channel: opened.channel, sign: signer, wallet: opened.wallet };
  });
  joinTimes.push(ms);
  return { i, id, channel, sign, wallet, phone: await relay.connect(code), total: 0n };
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
      if (options.together) await sleep(randomInt(BETWEEN_NOTES_MS / 2, BETWEEN_NOTES_MS * 1.5));
    }
  };
  if (options.together) await Promise.all(guests.map(one));
  else for (const guest of guests) await one(guest);
}

let kept: boolean | null = null;
/** False when something was wrong while money was outstanding. */
let waited = true;
/** The transaction a guest took their own refund with. */
let refundTaken: string | null = null;
if (options.restart && !options.mixed) {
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
let sprayed = guests.reduce((sum, { total }) => sum + total, 0n);
console.log("sprayed", formatDollars(sprayed), "ack median", percentile(ackTimes, 0.5).toFixed(1));

/** Has the host do something, waits for it to be over, and says how the party stands. */
async function settle(action: "end" | "retry"): Promise<WireParty> {
  const over = hall.until(
    (m) => m.t === "party" && (m.party.status === "settled" || m.party.status === "partial"),
  );
  await relay.call(`/parties/${code}`, { do: action }, hostToken);
  await over;
  return relay.call<WireParty>(`/parties/${code}`);
}

/** Follows every deposit on the ledger, and checks that the server says the same. */
async function readBooks(party: WireParty) {
  const { budgets, balances } = await readBudgets(new rpc.Server(network.rpcUrl), network.token, [
    ...guests.map(({ channel }) => channel),
    contract,
  ]);
  const books = { deposited: 0n, paid: 0n, returned: 0n, remaining: 0n };
  let agree = true;
  for (const guest of guests) {
    const budget = budgets.get(guest.channel);
    const shown = party.guests.find(({ channel }) => channel === guest.channel);
    if (!budget || !shown) throw new Error("A budget is missing");
    const deposit = BigInt(shown.deposit);
    const returned = deposit - budget.withdrawn - budget.balance;
    books.deposited += deposit;
    books.paid += budget.withdrawn;
    books.returned += returned;
    books.remaining += budget.balance;
    agree &&=
      budget.withdrawn === guest.total &&
      shown.paid === String(budget.withdrawn) &&
      shown.returned === String(returned) &&
      shown.remaining === String(budget.balance);
  }
  const held = balances.get(contract) ?? 0n;
  const { settlement } = party;
  agree &&= settlement?.held === String(held) && settlement.received === String(books.paid - held);
  return { ...books, held, agree };
}
type Books = Awaited<ReturnType<typeof readBooks>>;
const inDollars = ({ agree, ...amounts }: Books) => ({
  ...Object.fromEntries(Object.entries(amounts).map(([name, one]) => [name, formatDollars(one)])),
  serverAgrees: agree,
});

/** What a restart mustn't change. */
const standing = ({ status, settlement, guests: seats }: WireParty) =>
  JSON.stringify([status, settlement, seats]);

/** Mends one account at a time, and checks after each that the server says only what is true. */
async function mend(payee: Keypair, wallet: Keypair, channel: string): Promise<WireParty> {
  if (options.restart) {
    const before = standing(party);
    console.log("RESTART THE SERVER NOW");
    await relay.throughRestart(NOTICED_WITHIN_MS);
    party = await relay.call<WireParty>(`/parties/${code}`);
    kept = standing(party) === before;
    console.log("back, with the refund and the payout still waiting:", kept);
    hall = await relay.connect(code);
  }
  await holdDollar(network, payee);
  party = await settle("retry");
  const paid = await readBooks(party);
  const { dollars: arrived } = await relay.call<AccountReply>(`/accounts/${payee.publicKey()}`);
  waited &&=
    party.status === "partial" &&
    paid.agree &&
    paid.held === 0n &&
    paid.remaining === DEPOSIT - (bounced?.total ?? 0n) &&
    arrived === String(sprayed);
  console.log("the celebrant's account has", formatDollars(BigInt(arrived ?? 0)));
  console.log("with only the refund left", party.status, inDollars(paid));

  const transactions = party.settlement?.hashes.length;
  await holdDollar(network, wallet);
  const noticed = hall.until(
    (m) => m.t === "party" && m.party.status === "settled",
    NOTICED_WITHIN_MS,
  );
  const { hash } = await submitContract(wallet, invoke(channel, "refund", []));
  console.log("the guest took the refund", hash);
  refundTaken = hash;
  await noticed;
  party = await relay.call<WireParty>(`/parties/${code}`);
  waited &&= party.settlement?.hashes.length === transactions;
  return party;
}

let withoutUs: { paid: string; transactions: string[] } | null = null;
if (options["without-us"]) {
  const file = await relay.call<SignedTotals>(`/parties/${code}/totals`, undefined, hostToken);
  const payer = guests[0]?.wallet;
  if (!payer) throw new Error("There is no guest to pay");
  const sent = await payCelebrant(payer, contract, await checkTotals(file));
  const left = (await checkTotals(file)).reduce((sum, { owed }) => sum + owed, 0n);
  if (left !== 0n) throw new Error(`${formatDollars(left)} is still owed`);
  withoutUs = { paid: formatDollars(sprayed), transactions: sent.map(({ hash }) => hash) };
  console.log("paid without the server", withoutUs);
}

/** A guest who takes the budget back during the party, and how long the server took to notice. */
let left: { askHash: string; noticedAfterMs: number; settled: string | null } | null = null;
if (leave) {
  const [leaver, stays] = guests;
  if (!leaver?.wallet || !stays) throw new Error("There is nobody to leave");
  const gone = hall.until(
    (m) =>
      m.t === "party" &&
      m.party.guests.some(({ id, state }) => id === leaver.id && state === "closed"),
    NOTICED_WITHIN_MS,
  );
  const asked = await submitContract(leaver.wallet, invoke(leaver.channel, "close_start", []));
  console.log("a guest asked for the budget back", asked.hash);
  const [, noticedAfterMs] = await timed(() => gone);
  const now = await relay.call<WireParty>(`/parties/${code}`);
  const seat = now.guests.find(({ id }) => id === leaver.id);
  waited &&=
    now.status === "open" &&
    seat?.paid === String(leaver.total) &&
    seat.returned === String(DEPOSIT - leaver.total);
  left = { askHash: asked.hash, noticedAfterMs, settled: seat?.settlementHash ?? null };
  console.log("settled alone while the party goes on", waited, left);
  await flick(stays, 5);
  sprayed += dollars(5n);
}
const bounced = options.bounce || options.mixed ? guests[0] : undefined;
if (bounced?.wallet) await dropDollar(network, bounced.wallet);
if (payee) await dropDollar(network, payee);
const [ended, settleMs] = await timed(() => settle("end"));
let party = ended;
let whileWaiting: Books | null = null;
if (bounced?.wallet) {
  whileWaiting = await readBooks(party);
  const shown = party.guests.find(({ channel }) => channel === bounced.channel);
  waited =
    party.status === "partial" &&
    shown?.state === "refund_pending" &&
    whileWaiting.agree &&
    whileWaiting.remaining === DEPOSIT - bounced.total &&
    whileWaiting.held === (payee ? sprayed : 0n);
  console.log("while the refund waits", party.status, inDollars(whileWaiting));
  if (payee) {
    party = await mend(payee, bounced.wallet, bounced.channel);
  } else {
    await holdDollar(network, bounced.wallet);
    party = await settle("retry");
  }
}
const books = await readBooks(party);
console.log("in the end", party.status, inDollars(books));
for (const { phone } of guests) phone.socket.close();
hall.socket.close();

const repeated =
  options.again && celebrant
    ? await askAgain(relay, network, {
        code,
        contract,
        hostToken,
        transactions: party.settlement?.hashes ?? [],
        celebrant: celebrant.publicKey(),
        guests: guests.flatMap(({ channel, wallet }) => (wallet ? [{ channel, wallet }] : [])),
      })
    : null;
if (repeated) {
  console.log("asked again", repeated.hostRequests.answers, repeated.settlementSentAgain);
  console.log("nothing moved:", repeated.nothingMoved);
  const later = await relay.call<WireParty>(`/parties/${code}`);
  repeated.nothingMoved &&=
    later.status === "settled" &&
    JSON.stringify(later.settlement) === JSON.stringify(party.settlement);
}

const pass =
  party.status === "settled" &&
  books.agree &&
  books.remaining === 0n &&
  books.held === 0n &&
  party.settlement?.received === String(sprayed) &&
  waited &&
  kept !== false &&
  repeated?.nothingMoved !== false;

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
  received: party.settlement?.received,
  books: inDollars(books),
  whileRefundWaited: whileWaiting && inDollars(whileWaiting),
  paidWithoutUs: withoutUs,
  payoutBounced: options.mixed,
  askedAgain: repeated,
  refundTakenByGuest: refundTaken,
  leftEarly: left,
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
  `celebrant received ${formatDollars(BigInt(party.settlement?.received ?? 0))} in ${settleMs} ms`,
);
for (const hash of party.settlement?.hashes ?? [])
  console.log(`  settlement      ${explorer(hash)}`);
console.log(pass ? "PASS: the ledger agrees with every total" : "FAIL: the ledger doesn't agree");
if (options.record) {
  const folder = new URL("../docs/evidence/live/", import.meta.url);
  mkdirSync(folder, { recursive: true });
  writeFileSync(new URL(`${options.record}.json`, folder), `${JSON.stringify(result, null, 2)}\n`);
  // Demo parties have a host too: the script. Anybody can check the party with this file.
  const totals = await relay.call<SignedTotals>(`/parties/${code}/totals`, undefined, hostToken);
  const beside = new URL("../docs/evidence/totals/", import.meta.url);
  mkdirSync(beside, { recursive: true });
  writeFileSync(new URL(`${options.record}.json`, beside), `${JSON.stringify(totals, null, 2)}\n`);
}
process.exitCode = pass ? 0 : 1;
