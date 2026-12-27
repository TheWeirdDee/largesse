import { Asset, Keypair, Networks, StrKey } from "@stellar/stellar-sdk";

export interface Config {
  port: number;
  databasePath: string;
  allowedOrigins: string[];
  /** The header the host's proxy puts the visitor's address in. Null when there is no proxy. */
  addressHeader: string | null;
  passphrase: string;
  rpcUrl: string;
  asset: Asset;
  channelWasm: string;
  partyWasm: string;
  /** Deploys party contracts. */
  deployer: Keypair;
  /** The only account that may close budgets. It can't choose where the money goes. */
  settler: Keypair;
  /** Hands out test dollars to visitors' wallets. */
  faucet: Keypair;
  /** Guests of the demo parties. */
  pool: Keypair[];
  /** An account of ours that stands in for a celebrant. */
  testCelebrant: string;
}

type Environment = Record<string, string | undefined>;

export function readConfig(env: Environment): Config {
  const need = (name: string): string => {
    const value = env[name]?.trim();
    if (!value) throw new Error(`${name} is not set`);
    return value;
  };
  const key = (name: string, secret: string): Keypair => {
    // Checked here so that a bad value never ends up in an error message.
    if (!StrKey.isValidEd25519SecretSeed(secret)) throw new Error(`${name} is not a secret key`);
    return Keypair.fromSecret(secret);
  };
  const list = (name: string) =>
    need(name)
      .split(",")
      .map((item) => item.trim())
      .filter((item) => item !== "");
  const wasm = (name: string): string => {
    const value = need(name);
    if (!/^[0-9a-f]{64}$/.test(value)) throw new Error(`${name} is not a code hash`);
    return value;
  };
  const testnetOnly = (passphrase: string): string => {
    // Transactions are signed for one network. This is what keeps ours off the one with real money.
    if (passphrase !== Networks.TESTNET) throw new Error("Largesse only runs on Stellar testnet");
    return passphrase;
  };
  return {
    port: Number(env.PORT ?? env.RELAY_PORT ?? 8787),
    databasePath: need("RELAY_DATABASE_PATH"),
    allowedOrigins: list("RELAY_ALLOWED_ORIGINS"),
    addressHeader: env.RELAY_ADDRESS_HEADER?.trim().toLowerCase() || null,
    passphrase: testnetOnly(need("STELLAR_NETWORK_PASSPHRASE")),
    rpcUrl: need("STELLAR_RPC_URL"),
    asset: new Asset(need("ASSET_CODE"), need("ASSET_ISSUER")),
    channelWasm: wasm("CHANNEL_WASM_HASH"),
    partyWasm: wasm("PARTY_WASM_HASH"),
    deployer: key("RELAY_DEPLOYER_SECRET", need("RELAY_DEPLOYER_SECRET")),
    settler: key("RELAY_SETTLER_SECRET", need("RELAY_SETTLER_SECRET")),
    faucet: key("RELAY_FAUCET_SECRET", need("RELAY_FAUCET_SECRET")),
    pool: list("DEMO_POOL_SECRETS").map((secret) => key("DEMO_POOL_SECRETS", secret)),
    testCelebrant: need("DEMO_CELEBRANT_ADDRESS"),
  };
}
