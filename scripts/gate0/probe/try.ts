/** Walks the probe's two flows from a script, with a local key standing in for the wallet. */
import { bytesToHex, dollars, signCommitment } from "@largesse/core";
import { Keypair, Networks, StrKey, TransactionBuilder } from "@stellar/stellar-sdk";
import { WebSocket } from "ws";
import { percentile } from "../../lib/report.js";

const base = process.argv[2];
if (!base) throw new Error("Usage: try.ts <probe address> [idle seconds]");
const idleSeconds = Number(process.argv[3] ?? 0);

const socket = new WebSocket(`${base.replace(/^http/, "ws")}/ws`);
await new Promise((resolve, reject) => socket.once("open", resolve).once("error", reject));
socket.on("close", () => {
  if (!finished) throw new Error("Connection closed early");
});
let finished = false;
const key = Keypair.random();
const channel = StrKey.encodeContract(key.rawPublicKey());
const flick = async (seq: number, forge = false) => {
  const started = performance.now();
  const cumulative = dollars(BigInt(seq));
  const signer = forge ? Keypair.random() : key;
  const signature = bytesToHex(signCommitment(signer, Networks.TESTNET, channel, cumulative));
  const reply = new Promise<string>((resolve) => {
    socket.once("message", (data) => resolve(String(data)));
  });
  const publicKey = bytesToHex(key.rawPublicKey());
  socket.send(
    JSON.stringify({ seq, key: publicKey, channel, cumulative: String(cumulative), signature }),
  );
  const { valid } = JSON.parse(await reply);
  return { valid, ms: performance.now() - started };
};
const samples: number[] = [];
for (let seq = 1; seq <= 50; seq++) samples.push((await flick(seq)).ms);
console.log("flicks", {
  medianMs: percentile(samples, 0.5).toFixed(1),
  p95Ms: percentile(samples, 0.95).toFixed(1),
  forgedAccepted: (await flick(51, true)).valid,
});

const post = async (path: string, body: object): Promise<Record<string, string>> => {
  const response = await fetch(`${base}${path}`, { method: "POST", body: JSON.stringify(body) });
  if (!response.ok) throw new Error(await response.text());
  return Object.assign({}, await response.json());
};
const wallet = Keypair.random();
const address = wallet.publicKey();
const commitmentKey = bytesToHex(Keypair.random().rawPublicKey());
for (let round = 0; round < 2; round++) {
  const { step, xdr } = await post("/wallet/prepare", { address, commitmentKey });
  if (!xdr) throw new Error("No transaction to sign");
  const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
  tx.sign(wallet);
  console.log(step, await post("/wallet/submit", { xdr: tx.toXDR(), wallet: "script" }));
}

if (idleSeconds > 0) {
  const started = Date.now();
  while (Date.now() - started < idleSeconds * 1000) {
    await new Promise((resolve) => setTimeout(resolve, 20_000));
    await flick(60);
  }
  console.log(`one connection stayed open for ${Math.round((Date.now() - started) / 1000)} s`);
}
finished = true;
socket.close();
