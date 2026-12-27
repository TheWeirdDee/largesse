/**
 * Takes budgets back after the real wait of about 12 hours, with no party server anywhere. The party
 * is one our server never heard of, and the key that could close its budgets is thrown away.
 *
 *   tsx long-recovery.ts start     opens three budgets, signs totals and asks for the money back
 *   tsx long-recovery.ts finish    waits until the network allows it, then takes the money back
 *
 * - `lost`: totals were signed and nobody kept them. The guest gets everything back.
 * - `kept`: a stranger hands in an old total and then the last one during the wait.
 * - `late`: a stranger hands in the last total when the wait is over, just before the guest.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import {
  bytesToHex,
  dollars,
  formatDollars,
  hexToBytes,
  readBudgets,
  WAIT_LEDGERS,
} from "@largesse/core";
import { Keypair, Operation } from "@stellar/stellar-sdk";
import { commit, itemsArg } from "./lib/channel.js";
import { balanceOf, createParty, join, token } from "./lib/party.js";
import {
  assetOf,
  cliKey,
  derivedKey,
  invoke,
  server,
  submitClassic,
  submitContract,
  TransactionFailed,
} from "./lib/stellar.js";

const FOLDER = new URL("../docs/evidence/recovery/", import.meta.url);
const STARTED = new URL("long-start.json", FOLDER);
const DEPOSIT = dollars(50n);
const SIGNED = { lost: [5n, 25n, 37n], kept: [5n, 25n, 37n], late: [20n] } as const;
type Name = keyof typeof SIGNED;
const NAMES: Name[] = ["lost", "kept", "late"];

interface Opened {
  channel: string;
  openHash: string;
  askHash: string;
  readyAt: number;
  /** Every total the guest signed, in order. */
  signed: { total: string; signature: string }[];
}
interface Started {
  at: string;
  party: string;
  createHash: string;
  celebrant: string;
  guest: string;
  waitLedgers: number;
  budgets: Record<Name, Opened>;
  earlyRefund: string;
  collectedWhileWaiting: { oldTotal: string; lastTotal: string };
}

/** Pays for calls anybody could make. */
const stranger = cliKey("deployer");
/** Used for this and nothing else. */
const guest = derivedKey(stranger, "long-recovery");
const save = (at: URL, value: object) => {
  mkdirSync(FOLDER, { recursive: true });
  writeFileSync(at, `${JSON.stringify(value, null, 2)}\n`);
};

async function handIn(party: string, budget: Opened, which: number): Promise<string> {
  const one = budget.signed.at(which);
  if (!one) throw new Error("No such total");
  const item = {
    channel: budget.channel,
    amount: BigInt(one.total),
    signature: hexToBytes(one.signature),
  };
  return (await submitContract(stranger, invoke(party, "settle_all", [itemsArg([item])]))).hash;
}

/** What the network says when the guest is too early. */
async function refusedRefund(channel: string): Promise<string> {
  try {
    await submitContract(guest, invoke(channel, "refund", []));
  } catch (error) {
    if (error instanceof TransactionFailed && error.stage === "simulate") return error.message;
    throw error;
  }
  throw new Error("The refund went through before the wait was over");
}

async function start() {
  const issuer = cliKey("issuer");
  const asset = assetOf(issuer.publicKey());
  const source = issuer.publicKey();
  const destination = guest.publicKey();
  await submitClassic(
    stranger,
    [
      Operation.createAccount({ destination, startingBalance: "20" }),
      Operation.changeTrust({ asset, source: destination }),
      Operation.payment({ destination, asset, amount: "150", source }),
    ],
    [guest, issuer],
  );
  const celebrant = cliKey("recipient").publicKey();
  const { party, created } = await createParty(celebrant, Keypair.random().publicKey());
  const budgets: Partial<Record<Name, Opened>> = {};
  for (const name of NAMES) {
    const { channel, key, opened } = await join(party, guest, DEPOSIT, WAIT_LEDGERS);
    const signed = SIGNED[name].map((total) => {
      const { amount, signature } = commit(key, channel, dollars(total));
      return { total: String(amount), signature: bytesToHex(signature) };
    });
    const asked = await submitContract(guest, invoke(channel, "close_start", []));
    const readyAt = asked.ledger + WAIT_LEDGERS;
    budgets[name] = { channel, openHash: opened.hash, askHash: asked.hash, readyAt, signed };
    console.log(name, channel, "asked for in ledger", asked.ledger, "ready at", readyAt);
  }
  const { lost, kept, late } = budgets;
  if (!lost || !kept || !late) throw new Error("A budget is missing");
  const started: Started = {
    at: new Date().toISOString(),
    party,
    createHash: created.hash,
    celebrant,
    guest: destination,
    waitLedgers: WAIT_LEDGERS,
    budgets: { lost, kept, late },
    earlyRefund: await refusedRefund(lost.channel),
    collectedWhileWaiting: {
      oldTotal: await handIn(party, kept, 0),
      lastTotal: await handIn(party, kept, -1),
    },
  };
  save(STARTED, started);
  console.log("started", started.at);
}

async function finish() {
  const started: Started = JSON.parse(readFileSync(STARTED, "utf8"));
  const { party, budgets } = started;
  const readyAt = Math.max(...NAMES.map((name) => budgets[name].readyAt));
  for (;;) {
    // The laptop may sleep and the public server may hiccup. The wait only ever ends later.
    const ledger = await server.getLatestLedger().then(
      ({ sequence }) => sequence,
      (error: unknown) => {
        console.log("couldn't ask Stellar", String(error));
        return 0;
      },
    );
    if (ledger >= readyAt) break;
    await new Promise((resolve) => setTimeout(resolve, 60_000));
  }
  const all = NAMES.map((name) => budgets[name].channel);
  const readAll = async () => (await readBudgets(server, token(), all)).budgets;
  const lateTotal = await handIn(party, budgets.late, -1);
  const before = await readAll();
  const refunds = [];
  let pass = true;
  for (const name of NAMES) {
    const { channel, signed } = budgets[name];
    const collected = before.get(channel)?.withdrawn;
    const had = await balanceOf(guest.publicKey());
    const { hash, ledger } = await submitContract(guest, invoke(channel, "refund", []));
    const returned = (await balanceOf(guest.publicKey())) - had;
    const last = BigInt(signed.at(-1)?.total ?? 0);
    const expected = name === "lost" ? 0n : last;
    const left = (await readAll()).get(channel)?.balance;
    pass &&= collected === expected && returned === DEPOSIT - expected && left === 0n;
    refunds.push({
      name,
      signed: formatDollars(last),
      collected: formatDollars(collected ?? -1n),
      returned: formatDollars(returned),
      waitedLedgers: ledger - (budgets[name].readyAt - started.waitLedgers),
      ledger,
      hash,
    });
  }
  const result = { at: new Date().toISOString(), pass, lateTotal, refunds };
  save(new URL("long-finish.json", FOLDER), result);
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = pass ? 0 : 1;
}

const step = process.argv[2];
if (step === "start") await start();
else if (step === "finish") await finish();
else throw new Error("Usage: long-recovery.ts start | finish");
