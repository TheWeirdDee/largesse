/**
 * The real party server over a pretend ledger, for browser tests of what testnet won't do on
 * request: refunds that bounce, payouts that can't land, a network that goes quiet. It only ever
 * runs in tests. Nothing it settles is real, and none of it is recorded as evidence.
 */
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MAX_GUESTS } from "@largesse/core/wire";
import { Keypair } from "@stellar/stellar-sdk";
import { startRelay } from "../src/server.js";
import { CHANNEL_WASM, FakeChain, newContract, PASSPHRASE, TOKEN } from "./fake-chain.js";

const PORT = 8787;
const CONTROL_PORT = 8788;
const HOURS = 3_600_000;
const celebrant = Keypair.random().publicKey();

async function open() {
  const folder = mkdtempSync(join(tmpdir(), "largesse-simulated-"));
  const chain = new FakeChain();
  chain.holders.set(celebrant, 0n);
  const relay = await startRelay({
    port: PORT,
    databasePath: join(folder, "relay.db"),
    allowedOrigins: [process.env.SITE ?? "http://localhost:3100"],
    addressHeader: null,
    chain,
    network: {
      passphrase: PASSPHRASE,
      rpcUrl: "https://rpc.test",
      token: TOKEN,
      assetCode: "USD",
      assetIssuer: Keypair.random().publicKey(),
      channelWasm: CHANNEL_WASM,
      testCelebrant: celebrant,
    },
  });
  const close = async () => {
    await relay.stop();
    rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
  };
  return { chain, relay, close };
}

let now = await open();

const orders: Record<string, (value: string) => unknown> = {
  /** A clean server, for the next test. */
  reset: async () => {
    await now.close();
    now = await open();
  },
  /** The account behind this guest's budget stops taking dollars. */
  bounce: (guest) => {
    const { chain, relay } = now;
    const channel = relay.store.guest(guest)?.channel ?? "";
    const funder = chain.ledger.get(channel)?.funder;
    if (!funder) throw new Error("No such guest");
    chain.trouble.cannotReceive = new Set([funder]);
  },
  holdPayouts: () => {
    now.chain.trouble.payoutHeld = true;
  },
  /** The ledger won't show what this party's contract holds. */
  hideParty: (code) => {
    now.chain.trouble.unseen = new Set([now.relay.store.party(code)?.contract ?? ""]);
  },
  /** The guest waited out the 12 hours and took the whole budget back. */
  empty: (guest) => {
    const budget = now.chain.ledger.get(now.relay.store.guest(guest)?.channel ?? "");
    if (!budget) throw new Error("No such guest");
    budget.closesAt = 1;
    budget.balance = 0n;
  },
  /** What stands in the way of an account taking dollars. */
  missing: (address) => now.chain.states.set(address, "missing"),
  poor: (address) => {
    now.chain.states.set(address, "poor");
    now.chain.lumens.set(address, 0n);
  },
  noTrustline: (address) => now.chain.states.set(address, "noTrustline"),
  unauthorized: (address) => now.chain.states.set(address, "unauthorized"),
  issuer: (address) => now.chain.states.set(address, "issuer"),
  ready: (address) => {
    now.chain.states.set(address, "ready");
    now.chain.holders.set(address, 0n);
  },
  /** The network finds that a passkey's approval doesn't fit. */
  refuseApprovals: () => {
    now.chain.trouble.refuseApprovals = true;
  },
  /** How many accounts and budgets passkeys have opened, to see that nothing happened twice. */
  passkeys: () => `${now.chain.passkeys.size} accounts, ${now.chain.sponsored.length} budgets`,
  /** Everybody the party has room for is there already, except as many as asked. */
  fill: (order) => {
    const [code = "", free = "0"] = order.split("-");
    for (let i = now.relay.store.countGuests(code); i < MAX_GUESTS - Number(free); i++) {
      now.relay.store.addGuest({
        id: randomUUID(),
        code,
        channel: newContract(),
        commitmentKey: "11".repeat(32),
        name: `Guest ${i}`,
        place: null,
        deposit: 10_000_000n,
        signature: "11".repeat(64),
        openHash: null,
      });
    }
  },
  /** Looks for budgets whose guests never heard back, which the server does every 20 seconds. */
  places: () => now.relay.checkPlaces(),
  silence: () => {
    now.chain.trouble.unreachable = true;
  },
  heal: () => {
    now.chain.trouble = {};
  },
  /** What the server does by itself every few minutes, as if the rests between had passed. */
  recheck: (code) => now.relay.settler.recheck(code, Date.now() + 24 * HOURS),
};

createServer(async (request, response) => {
  const [order = "", value = ""] = (request.url ?? "").slice(1).split("/");
  try {
    const answer = order ? await orders[order]?.(value) : celebrant;
    response.writeHead(order in orders || !order ? 200 : 404);
    response.end(typeof answer === "string" ? answer : "done");
  } catch (error) {
    response.writeHead(500).end(String(error));
  }
}).listen(CONTROL_PORT, "127.0.0.1");
