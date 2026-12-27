/**
 * Does what Largesse's own settler is trusted never to do: closes a budget with a total the guest had
 * already gone beyond. It shows on testnet that the contract can't prevent this, and leaves the signed
 * totals behind for `verify-party` to catch it. The party and its settler are used for this only.
 *
 *   tsx stale-party.ts
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { bytesToHex, dollars, type SignedTotals } from "@largesse/core";
import { Operation } from "@stellar/stellar-sdk";
import { commit, itemsArg } from "./lib/channel.js";
import { createParty, join, token } from "./lib/party.js";
import {
  assetOf,
  cliKey,
  derivedKey,
  invoke,
  PASSPHRASE,
  submitClassic,
  submitContract,
} from "./lib/stellar.js";

const deployer = cliKey("deployer");
const issuer = cliKey("issuer");
const settler = derivedKey(deployer, `stale-settler-${Date.now()}`);
const guest = derivedKey(deployer, `stale-guest-${Date.now()}`);
const asset = assetOf(issuer.publicKey());

await submitClassic(
  deployer,
  [
    Operation.createAccount({ destination: settler.publicKey(), startingBalance: "5" }),
    Operation.createAccount({ destination: guest.publicKey(), startingBalance: "10" }),
    Operation.changeTrust({ asset, source: guest.publicKey() }),
    Operation.payment({
      destination: guest.publicKey(),
      asset,
      amount: "100",
      source: issuer.publicKey(),
    }),
  ],
  [guest, issuer],
);
const { party } = await createParty(cliKey("recipient").publicKey(), settler.publicKey());
const honest = await join(party, guest, dollars(50n));
const cheated = await join(party, guest, dollars(50n));
const last = [
  commit(honest.key, honest.channel, dollars(20n)),
  commit(cheated.key, cheated.channel, dollars(37n)),
];
const old = commit(cheated.key, cheated.channel, dollars(25n));
const items = itemsArg([...last.slice(0, 1), old]);
const { hash } = await submitContract(settler, invoke(party, "close_all", [items]));

const file: SignedTotals = {
  network: PASSPHRASE,
  party,
  token: token(),
  totals: last.map(({ channel, amount, signature }) => ({
    channel,
    amount: String(amount),
    signature: bytesToHex(signature),
  })),
};
const folder = new URL("../docs/evidence/totals/", import.meta.url);
mkdirSync(folder, { recursive: true });
writeFileSync(new URL("stale.json", folder), `${JSON.stringify(file, null, 2)}\n`);
console.log("party", party, "closed with an old total in", hash);
