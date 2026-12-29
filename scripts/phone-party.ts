/**
 * Reads the party that was held with a real phone back from Stellar, and writes what moved to
 * docs/evidence/phone.json. The person holding the phone made these transactions, not a script.
 *
 *   tsx phone-party.ts <funding transaction> <settling transaction>
 */
import { writeFileSync } from "node:fs";

const HORIZON = "https://horizon-testnet.stellar.org";
const [funded, settled] = process.argv.slice(2);
if (!funded || !settled) throw new Error("Give the funding and the settling transaction");

interface Change {
  from: string;
  to: string;
  amount: string;
}

async function transfers(hash: string): Promise<{ at: string; moved: Change[] }> {
  const response = await fetch(`${HORIZON}/transactions/${hash}/operations`);
  if (!response.ok) throw new Error(`Horizon answered ${response.status} for ${hash}`);
  const { _embedded }: { _embedded: { records: Operation[] } } = JSON.parse(await response.text());
  const [operation] = _embedded.records;
  if (!operation?.transaction_successful) throw new Error(`${hash} didn't go through`);
  return { at: operation.created_at, moved: operation.asset_balance_changes };
}

interface Operation {
  created_at: string;
  transaction_successful: boolean;
  asset_balance_changes: Change[];
}

const [deposit] = (await transfers(funded)).moved;
const { at, moved } = await transfers(settled);
const refund = moved.find(({ to }) => to === deposit?.from);
const collected = moved.find(({ from, to }) => from === deposit?.to && to !== deposit?.from);
if (!deposit || !refund || !collected) throw new Error("That isn't one guest's budget");

const record = {
  at,
  deposit: deposit.amount,
  sprayed: collected.amount,
  returned: refund.amount,
  transactions: { funded, settled },
};
writeFileSync(
  new URL("../docs/evidence/phone.json", import.meta.url),
  `${JSON.stringify(record, null, 2)}\n`,
);
console.log(record);
