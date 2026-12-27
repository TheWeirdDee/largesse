/**
 * Pays a party's celebrant from the signed totals its host downloaded. Doesn't talk to the party
 * server, and the money can't go to anyone else. Without --send it only checks the file.
 *
 *   cat <signed totals file> | pnpm pay-celebrant [--send]
 */
import { json } from "node:stream/consumers";
import { parseArgs } from "node:util";
import { formatDollars, type SignedTotals } from "@largesse/core";
import { Keypair } from "@stellar/stellar-sdk";
import { EXPLORER, server } from "./lib/stellar.js";
import { checkTotals, payCelebrant } from "./lib/totals.js";

const { values } = parseArgs({ options: { send: { type: "boolean", default: false } } });
if (process.stdin.isTTY) {
  throw new Error("Usage: cat <signed totals file> | pnpm pay-celebrant [--send]");
}
const file = (await json(process.stdin)) as SignedTotals;
const totals = await checkTotals(file);
const owed = totals.reduce((sum, one) => sum + one.owed, 0n);
console.log(`${totals.length} signed totals. Every signature is its guest's.`);
console.log(`still owed to the celebrant: ${formatDollars(owed)}`);

if (values.send && owed > 0n) {
  const payer = Keypair.random();
  await server.fundAddress(payer.publicKey());
  for (const { hash } of await payCelebrant(payer, file.party, totals)) {
    console.log(`paid: ${EXPLORER}/tx/${hash}`);
  }
}
