/**
 * Pays a party's celebrant from the signed totals its host downloaded. Doesn't talk to the party
 * server, and the money can't go to anyone else. Money the party contract already holds, because the
 * celebrant couldn't take it before, goes along. Without --send it only checks the file.
 *
 *   cat <signed totals file> | pnpm pay-celebrant [--send]
 */
import { json } from "node:stream/consumers";
import { parseArgs } from "node:util";
import { formatDollars, readBudgets, type SignedTotals } from "@largesse/core";
import { Keypair } from "@stellar/stellar-sdk";
import { EXPLORER, HORIZON_URL, invoke, server, submitContract } from "./lib/stellar.js";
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

const { balances } = await readBudgets(server, file.token, [file.party]);
const held = balances.get(file.party) ?? 0n;
if (held > 0n) console.log(`waiting in the party contract: ${formatDollars(held)}`);

if (values.send && owed + held > 0n) {
  const payer = Keypair.random();
  await server.fundAddress(payer.publicKey());
  // Handing in totals also pays what is held. With none left to hand in, it takes a call of its own.
  const sent =
    owed > 0n
      ? await payCelebrant(payer, file.party, totals)
      : [await submitContract(payer, invoke(file.party, "pay_out", []))];
  for (const { hash } of sent) {
    console.log(`paid: ${EXPLORER}/tx/${hash}`);
    console.log(`      ${HORIZON_URL}/transactions/${hash}/operations`);
  }
}
