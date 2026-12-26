/** Throwaway server for the two gate zero checks that need a real phone. Not part of the product. */
import { randomBytes } from "node:crypto";
import { fsyncSync, mkdirSync, openSync, readFileSync, writeSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { join as joinPath } from "node:path";
import { dollars, hexToBytes, verifyCommitment } from "@largesse/core";
import {
  Address,
  Asset,
  Keypair,
  Networks,
  Operation,
  rpc,
  StrKey,
  Transaction,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import { WebSocketServer } from "ws";
import { channelArgs } from "../../lib/channel.js";
import { build, findAccount, horizon, send, simulate } from "../../lib/stellar.js";

const need = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
};

const faucet = Keypair.fromSecret(need("PROBE_FAUCET_SECRET"));
const asset = new Asset("USD", need("PROBE_ISSUER"));
const party = need("PROBE_PARTY");
const channelWasm = hexToBytes(need("PROBE_CHANNEL_WASM_HASH"));
const data = process.env.PROBE_DATA_DIR ?? "./data";
const page = readFileSync(new URL("./page.html", import.meta.url));
const script = readFileSync(new URL("./page.js", import.meta.url));
const MAX_CLAIMS = 30;
const MAX_BODY = 20_000;

mkdirSync(data, { recursive: true });
const flickLog = openSync(joinPath(data, "flicks.log"), "a");
const resultLog = openSync(joinPath(data, "results.log"), "a");
const append = (file: number, entry: object) => {
  writeSync(file, `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`);
  fsyncSync(file);
};

/** Only transactions this server built are submitted. */
const issued = new Map<string, "fund" | "open">();
let claims = 0;

async function body(request: IncomingMessage): Promise<Record<string, unknown>> {
  let text = "";
  for await (const chunk of request) {
    text += String(chunk);
    if (text.length > MAX_BODY) throw new Error("Body too large");
  }
  const parsed: unknown = JSON.parse(text);
  if (typeof parsed !== "object" || parsed === null) throw new Error("Expected an object");
  return { ...parsed };
}

/** One transaction, two signatures: creates the account, adds the dollar and pays in 25 of them. */
async function fundingTransaction(address: string): Promise<Transaction | null> {
  const known = await findAccount(address);
  const holding = known?.balances.find(
    (balance) => "asset_issuer" in balance && balance.asset_issuer === asset.issuer,
  );
  if (holding && Number.parseFloat(holding.balance) >= 5) return null;
  if (claims >= MAX_CLAIMS) throw new Error("The probe has run out of test money");
  const builder = new TransactionBuilder(await horizon.loadAccount(faucet.publicKey()), {
    fee: "10000",
    networkPassphrase: Networks.TESTNET,
  });
  if (!known) {
    builder.addOperation(Operation.createAccount({ destination: address, startingBalance: "5" }));
  }
  if (!holding) builder.addOperation(Operation.changeTrust({ asset, source: address }));
  builder.addOperation(Operation.payment({ destination: address, asset, amount: "25" }));
  const tx = builder.setTimeout(300).build();
  tx.sign(faucet);
  return tx;
}

/** The same deploy-and-open transaction a guest signs in the product, for a 5 dollar budget. */
async function openTransaction(address: string, commitmentKey: Uint8Array): Promise<Transaction> {
  const draft = await build(address, [
    Operation.createCustomContract({
      address: Address.fromString(address),
      wasmHash: channelWasm,
      salt: randomBytes(32),
      constructorArgs: channelArgs({
        token: asset.contractId(Networks.TESTNET),
        funder: address,
        commitmentKey,
        to: party,
        deposit: dollars(5n),
        waitLedgers: 100,
      }),
    }),
  ]);
  const { simulation } = await simulate(draft);
  return rpc.assembleTransaction(draft, simulation).build();
}

async function api(path: string, input: Record<string, unknown>): Promise<object> {
  if (path === "/result") {
    append(resultLog, { kind: "result", input });
    return { ok: true };
  }
  if (path === "/wallet/prepare") {
    const { address, commitmentKey } = input;
    if (typeof address !== "string" || !StrKey.isValidEd25519PublicKey(address)) {
      throw new Error("Not a Stellar address");
    }
    if (typeof commitmentKey !== "string") throw new Error("Missing spray key");
    const funding = await fundingTransaction(address);
    const step = funding ? "fund" : "open";
    const tx = funding ?? (await openTransaction(address, hexToBytes(commitmentKey)));
    issued.set(Buffer.from(tx.hash()).toString("hex"), step);
    return { step, xdr: tx.toXDR() };
  }
  if (path === "/wallet/submit") {
    if (typeof input.xdr !== "string") throw new Error("Missing transaction");
    const tx = TransactionBuilder.fromXDR(input.xdr, Networks.TESTNET);
    if (!(tx instanceof Transaction)) throw new Error("Unexpected transaction");
    const step = issued.get(Buffer.from(tx.hash()).toString("hex"));
    if (!step) throw new Error("This server didn't build that transaction");
    if (step === "fund") claims++;
    const sent = await send(tx, 0, null);
    const outcome = {
      step,
      hash: sent.hash,
      confirmMs: sent.confirmMs,
      channel: step === "open" ? String(sent.returnValue) : null,
    };
    append(resultLog, { kind: "wallet", wallet: input.wallet, ...outcome });
    return outcome;
  }
  throw new Error("Unknown path");
}

const reply = (response: ServerResponse, status: number, type: string, content: string | Buffer) =>
  response.writeHead(status, { "content-type": type, "cache-control": "no-store" }).end(content);

const http = createServer(async (request, response) => {
  const path = request.url?.split("?")[0] ?? "/";
  try {
    if (request.method === "POST") {
      const result = await api(path, await body(request));
      reply(response, 200, "application/json", JSON.stringify(result));
    } else if (path === "/") reply(response, 200, "text/html; charset=utf-8", page);
    else if (path === "/page.js") reply(response, 200, "text/javascript", script);
    else if (path === "/results") {
      reply(response, 200, "text/plain", readFileSync(joinPath(data, "results.log")));
    } else if (path === "/health") reply(response, 200, "application/json", '{"ok":true}');
    else reply(response, 404, "text/plain", "Not found");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed";
    console.error(path, message);
    reply(response, 400, "application/json", JSON.stringify({ error: message }));
  }
});

const sockets = new WebSocketServer({ server: http, path: "/ws", maxPayload: 2000 });
sockets.on("connection", (socket) => {
  socket.on("message", (raw) => {
    try {
      const { seq, key, channel, cumulative, signature } = JSON.parse(String(raw));
      const amount = BigInt(cumulative);
      const valid = verifyCommitment(key, Networks.TESTNET, channel, amount, hexToBytes(signature));
      if (valid) append(flickLog, { key, seq, cumulative, signature });
      socket.send(JSON.stringify({ seq, valid }));
    } catch {
      socket.close(1008, "Bad message");
    }
  });
});

http.listen(Number(process.env.PORT ?? 8080), () => console.log("probe ready"));
