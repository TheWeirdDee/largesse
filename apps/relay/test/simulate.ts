/**
 * The real party server over a pretend ledger, for browser tests of what testnet won't do on
 * request: refunds that bounce, payouts that can't land, a network that goes quiet. It only ever
 * runs in tests. Nothing it settles is real, and none of it is recorded as evidence.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Keypair } from "@stellar/stellar-sdk";
import { startRelay } from "../src/server.js";
import { CHANNEL_WASM, FakeChain, PASSPHRASE, TOKEN } from "./fake-chain.js";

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
    if (order) await orders[order]?.(value);
    response.writeHead(order in orders || !order ? 200 : 404).end(celebrant);
  } catch (error) {
    response.writeHead(500).end(String(error));
  }
}).listen(CONTROL_PORT, "127.0.0.1");
