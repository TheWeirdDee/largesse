import { Asset, Keypair, rpc } from "@stellar/stellar-sdk";
import { expect, it, onTestFinished, vi } from "vitest";
import { messageOf } from "../src/errors.js";
import { StellarChain } from "../src/stellar.js";
import { CHANNEL_WASM, PASSPHRASE } from "./fake-chain.js";

it("asks the public server again when it stumbles over a harmless question", async () => {
  const key = Keypair.random();
  const chain = new StellarChain({
    port: 0,
    databasePath: "",
    allowedOrigins: [],
    addressHeader: null,
    passphrase: PASSPHRASE,
    rpcUrl: "https://rpc.test",
    asset: new Asset("USD", key.publicKey()),
    channelWasm: CHANNEL_WASM,
    partyWasm: CHANNEL_WASM,
    deployer: key,
    settler: key,
    faucet: key,
    pool: [key],
    testCelebrant: key.publicKey(),
  });
  const ask = vi
    .spyOn(rpc.Server.prototype, "getLedgerEntries")
    // What the SDK throws when the server answers with an error.
    .mockRejectedValueOnce({ code: -32603, message: "internal error" })
    .mockResolvedValue({ entries: [], latestLedger: 1 });
  onTestFinished(() => ask.mockRestore());
  expect(await chain.holder(key.publicKey())).toEqual({ exists: false, dollars: null });
  expect(ask).toHaveBeenCalledTimes(2);
});

it("puts the server's own words in the log", () => {
  expect(messageOf({ code: -32603, message: "internal error" })).toBe("internal error");
  expect(messageOf(new Error("gone"))).toBe("gone");
  expect(messageOf({ code: 7 })).toBe('{"code":7}');
  expect(messageOf("odd")).toBe("odd");
});
