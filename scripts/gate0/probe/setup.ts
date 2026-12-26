/** Funds the probe's own small faucet and creates the party its channels pay. */
import { bytesToHex } from "@largesse/core";
import { Operation } from "@stellar/stellar-sdk";
import { artifact, wasmHash } from "../../lib/channel.js";
import { createParty } from "../../lib/party.js";
import { check, earlier } from "../../lib/report.js";
import { assetOf, cliKey, derivedKey, submitClassic } from "../../lib/stellar.js";

await check("probe-setup", async () => {
  const deployer = cliKey("deployer");
  const issuer = cliKey("issuer");
  const faucet = derivedKey(deployer, "probe-faucet");
  const asset = assetOf(earlier("g03-dollar", "issuer"));
  const funded = await submitClassic(
    deployer,
    [
      Operation.createAccount({ destination: faucet.publicKey(), startingBalance: "250" }),
      Operation.changeTrust({ asset, source: faucet.publicKey() }),
      Operation.payment({
        destination: faucet.publicKey(),
        asset,
        amount: "1000",
        source: issuer.publicKey(),
      }),
    ],
    [faucet, issuer],
  );
  const { party } = await createParty(
    cliKey("recipient").publicKey(),
    cliKey("settler").publicKey(),
  );
  return {
    pass: true,
    PROBE_ISSUER: issuer.publicKey(),
    PROBE_PARTY: party,
    PROBE_CHANNEL_WASM_HASH: bytesToHex(wasmHash(artifact("channel"))),
    faucet: faucet.publicKey(),
    hash: funded.hash,
  };
});
