/**
 * Pays a party's celebrant from the signed totals its host downloaded. Doesn't talk to the party
 * server, and the money can't go to anyone else. Without --send it only checks the file.
 *
 *   pnpm pay-celebrant <signed totals file> [--send]
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { formatDollars, type SignedTotals } from "@largesse/core";
import { Keypair } from "@stellar/stellar-sdk";
import { EXPLORER, server } from "./lib/stellar.js";
import { checkTotals, payCelebrant } from "./lib/totals.js";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { send: { type: "boolean", default: false } },
});
const [path] = positionals;
if (!path) throw new Error("Usage: pnpm pay-celebrant <signed totals file> [--send]");
// pnpm runs this in the scripts folder. The path is meant from where the person is.
const file: SignedTotals = JSON.parse(
  readFileSync(resolve(process.env.INIT_CWD ?? ".", path), "utf8"),
);
const totals = await checkTotals(file);
const owed = totals.reduce((sum, one) => sum + one.owed, 0n);
console.log(`${totals.length} signed totals, all genuine, for party contract ${file.party}`);
console.log(`still owed to the celebrant: ${formatDollars(owed)}`);

if (values.send && owed > 0n) {
  const payer = Keypair.random();
  await server.fundAddress(payer.publicKey());
  for (const { hash } of await payCelebrant(payer, file.party, totals)) {
    console.log(`paid: ${EXPLORER}/tx/${hash}`);
  }
}
