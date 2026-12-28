/**
 * Issues the test dollar if there is none yet, then creates and fills the relay's testnet accounts.
 * Safe to run again: it only does what's missing and tops up what's low. With `--env` it writes the
 * secrets to stdout instead, to be piped into a host or an .env file. See docs/deployment.md.
 */
import { dollars, formatAmount, instanceKey } from "@largesse/core";
import { Asset, type Keypair, Operation } from "@stellar/stellar-sdk";
import { artifact, wasmHash } from "./lib/channel.js";
import {
  assetOf,
  cliKey,
  derivedKey,
  findAccount,
  PASSPHRASE,
  RPC_URL,
  server,
  submitClassic,
  submitContract,
} from "./lib/stellar.js";

/**
 * An account sends one transaction per ledger, and a demo needs two budgets. With this many, ten
 * people who open the demo at the same moment don't queue behind each other for long.
 */
const POOL_SIZE = 16;

const parent = cliKey("deployer");
const deployer = derivedKey(parent, "relay-deployer");
const settler = derivedKey(parent, "relay-settler");
const faucet = derivedKey(parent, "relay-faucet");
const pool = Array.from({ length: POOL_SIZE }, (_, i) => derivedKey(parent, `relay-pool-${i}`));
const issuer = cliKey("issuer");
const celebrant = cliKey("recipient");

if (process.argv.includes("--env")) {
  if (process.stdout.isTTY) throw new Error("Pipe this somewhere, don't print it");
  const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
  const values = {
    STELLAR_NETWORK_PASSPHRASE: PASSPHRASE,
    STELLAR_RPC_URL: RPC_URL,
    ASSET_CODE: "USD",
    ASSET_ISSUER: issuer.publicKey(),
    CHANNEL_WASM_HASH: hex(wasmHash(artifact("channel"))),
    PARTY_WASM_HASH: hex(wasmHash(artifact("party"))),
    RELAY_DEPLOYER_SECRET: deployer.secret(),
    RELAY_SETTLER_SECRET: settler.secret(),
    RELAY_FAUCET_SECRET: faucet.secret(),
    DEMO_POOL_SECRETS: pool.map((key) => key.secret()).join(","),
    DEMO_CELEBRANT_ADDRESS: celebrant.publicKey(),
  };
  for (const [name, value] of Object.entries(values)) console.log(`${name}="${value}"`);
} else {
  const asset = assetOf(issuer.publicKey());
  /** Without an amount of dollars the account doesn't hold them at all. */
  const fill = async (label: string, key: Keypair, lumens: number, usd: bigint | null) => {
    const account = await findAccount(key.publicKey());
    const balance = (code: string) =>
      Number(
        account?.balances.find((one) =>
          "asset_code" in one ? one.asset_code === code : code === "XLM",
        )?.balance ?? 0,
      );
    const holdsDollars = account?.balances.some(
      (one) => "asset_issuer" in one && one.asset_issuer === issuer.publicKey(),
    );
    const operations = [];
    const signers: Keypair[] = [];
    if (!account) {
      operations.push(
        Operation.createAccount({ destination: key.publicKey(), startingBalance: String(lumens) }),
      );
    } else if (balance("XLM") < lumens / 2) {
      const amount = String(lumens / 2);
      operations.push(
        Operation.payment({ destination: key.publicKey(), asset: Asset.native(), amount }),
      );
    }
    if (usd !== null && !holdsDollars) {
      operations.push(Operation.changeTrust({ asset, source: key.publicKey() }));
      signers.push(key);
    }
    if (usd !== null && balance("USD") < Number(usd / 2n)) {
      signers.push(issuer);
      operations.push(
        Operation.payment({
          destination: key.publicKey(),
          asset,
          amount: formatAmount(dollars(usd)),
          source: issuer.publicKey(),
        }),
      );
    }
    if (operations.length > 0) {
      await submitClassic(parent, operations, signers);
    }
    console.log(label, key.publicKey(), operations.length > 0 ? "filled" : "fine");
  };
  await fill("issuer", issuer, 10, null);
  const token = asset.contractId(PASSPHRASE);
  if ((await server.getLedgerEntries(instanceKey(token))).entries.length === 0) {
    await submitContract(parent, Operation.createStellarAssetContract({ asset }));
    console.log("dollar", token, "made");
  }
  await fill("celebrant", celebrant, 100, 0n);
  await fill("deployer", deployer, 1500, null);
  await fill("settler", settler, 800, null);
  // The dollars cost nothing to issue. These last three weeks when every daily limit is used up.
  await fill("faucet", faucet, 2000, 4_000_000n);
  for (const [i, key] of pool.entries()) await fill(`pool ${i}`, key, 100, 1_000_000n);
}
