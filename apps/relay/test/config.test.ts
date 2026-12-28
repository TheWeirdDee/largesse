import { Keypair, Networks } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { readConfig } from "../src/config.js";

const secret = () => Keypair.random().secret();

const settings = () => ({
  RELAY_DATABASE_PATH: "relay.db",
  RELAY_ALLOWED_ORIGINS: "https://app.test, https://other.test",
  STELLAR_NETWORK_PASSPHRASE: Networks.TESTNET as string,
  STELLAR_RPC_URL: "https://rpc.test",
  ASSET_CODE: "USD",
  ASSET_ISSUER: Keypair.random().publicKey(),
  CHANNEL_WASM_HASH: "ab".repeat(32),
  PARTY_WASM_HASH: "cd".repeat(32),
  RELAY_DEPLOYER_SECRET: secret(),
  RELAY_SETTLER_SECRET: secret(),
  RELAY_FAUCET_SECRET: secret(),
  DEMO_POOL_SECRETS: [secret(), secret()].join(","),
  DEMO_CELEBRANT_ADDRESS: Keypair.random().publicKey(),
});

describe("the server's settings", () => {
  it("are read when everything is there", () => {
    const config = readConfig(settings());
    expect(config.allowedOrigins).toEqual(["https://app.test", "https://other.test"]);
    expect(config.pool).toHaveLength(2);
    expect(config.addressHeader).toBeNull();
  });

  it.each([Networks.PUBLIC, Networks.FUTURENET, "testnet"])("refuse the network %j", (network) => {
    const wrong = { ...settings(), STELLAR_NETWORK_PASSPHRASE: network };
    expect(() => readConfig(wrong)).toThrow("only runs on Stellar testnet");
  });

  it("say how many new accounts a day may cost, within what the faucet can pay", () => {
    const grants = (value?: string) =>
      readConfig({ ...settings(), RELAY_GRANTS_PER_DAY: value }).grantsPerDay;
    expect(grants()).toBe(600);
    expect(grants("")).toBe(600);
    expect(grants("750")).toBe(750);
    for (const wrong of ["0", "-1", "2001", "1e3", "lots"]) {
      expect(() => grants(wrong)).toThrow("whole number from 1 to 2000");
    }
  });

  it("never repeat a key that is wrong", () => {
    const mistyped = `${secret().slice(0, -1)}!`;
    const read = () => readConfig({ ...settings(), RELAY_SETTLER_SECRET: mistyped });
    expect(read).toThrow("RELAY_SETTLER_SECRET is not a secret key");
    expect(read).not.toThrow(mistyped);
  });
});
