import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { bytesToHex, dollars, formatAmount } from "@largesse/core";
import { Keypair } from "@stellar/stellar-sdk";
import {
  artifact,
  channelArgs,
  deploy,
  openChannel,
  uploadWasm,
  wasmHash,
} from "../lib/channel.js";
import { check, earlier, percentile } from "../lib/report.js";
import { cliKey, horizon, invoke, read, sc, submitContract } from "../lib/stellar.js";

const WAIT_LEDGERS = 100;
const PARTY_HOURS = 12;

/** Real close times of the last 200 testnet ledgers. */
async function ledgerSeconds(): Promise<number[]> {
  const page = await horizon.ledgers().order("desc").limit(200).call();
  const closed = page.records.map((ledger) => Date.parse(ledger.closed_at) / 1000);
  return closed.slice(1).map((time, i) => (closed[i] ?? time) - time);
}

/** Pass the path of an upstream channel_factory.wasm to try that route too. */
async function throughFactory(path: string, token: string) {
  const deployer = cliKey("deployer");
  const funder = cliKey("funder1");
  const wasm = readFileSync(path);
  await uploadWasm(deployer, wasm);
  const factory = await deploy(deployer, wasmHash(wasm), [
    sc.address(deployer.publicKey()),
    sc.bytes(wasmHash(artifact("channel"))),
  ]);
  const factoryId = String(factory.returnValue);
  const terms = {
    token,
    funder: funder.publicKey(),
    commitmentKey: Keypair.random().rawPublicKey(),
    to: cliKey("recipient").publicKey(),
    deposit: dollars(1n),
    waitLedgers: WAIT_LEDGERS,
  };
  const opened = await submitContract(
    funder,
    invoke(factoryId, "open", [sc.bytes(randomBytes(32)), ...channelArgs(terms)]),
  );
  return {
    factory: factoryId,
    channel: String(opened.returnValue),
    openHash: opened.hash,
    openMs: opened.confirmMs,
  };
}

await check("g04-channel", async () => {
  const token = earlier("g03-dollar", "tokenContract");
  const funder = cliKey("funder1");
  const wasm = artifact("channel");
  const upload = await uploadWasm(cliKey("deployer"), wasm);
  const { channel, opened } = await openChannel(funder, Keypair.random(), {
    token,
    to: cliKey("recipient").publicKey(),
    deposit: dollars(20n),
    waitLedgers: WAIT_LEDGERS,
  });
  const deposited: bigint = await read(funder.publicKey(), channel, "deposited");
  const balance: bigint = await read(funder.publicKey(), channel, "balance");
  const factoryPath = process.argv[2];
  const factory = factoryPath ? await throughFactory(factoryPath, token) : "not run";
  const gaps = await ledgerSeconds();
  const averageSeconds = gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length;

  return {
    pass: deposited === dollars(20n) && balance === dollars(20n),
    channelWasmHash: bytesToHex(wasmHash(wasm)),
    uploadHash: upload.hash,
    uploadMs: upload.confirmMs,
    channel,
    openHash: opened.hash,
    openMs: opened.confirmMs,
    openFee: opened.feeCharged,
    openResources: opened.resources,
    deposited: formatAmount(deposited),
    balance: formatAmount(balance),
    factory,
    ledgers: {
      sample: gaps.length,
      averageSeconds: Number(averageSeconds.toFixed(3)),
      p95Seconds: percentile(gaps, 0.95),
      partyWaitLedgers: Math.ceil((PARTY_HOURS * 3600) / averageSeconds),
    },
  };
});
