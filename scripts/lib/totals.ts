/** Has the celebrant paid from signed totals alone, without the party server or its keys. */
import {
  BATCH_SIZE,
  type Budget,
  hexToBytes,
  readBudgets,
  type SignedTotals,
} from "@largesse/core";
import { verifyCommitment } from "@largesse/core/verify";
import type { Keypair } from "@stellar/stellar-sdk";
import { itemsArg, type Settling } from "./channel.js";
import { type Confirmed, invoke, PASSPHRASE, server, submitContract } from "./stellar.js";

export interface CheckedTotal extends Settling {
  budget: Budget;
  /** What the celebrant would still get from this budget. */
  owed: bigint;
}

/** Holds every total against the ledger: the right party, a true signature, enough money. */
export async function checkTotals(file: SignedTotals): Promise<CheckedTotal[]> {
  if (file.network !== PASSPHRASE) throw new Error("These totals are for another network");
  const { budgets } = await readBudgets(
    server,
    file.token,
    file.totals.map(({ channel }) => channel),
  );
  return file.totals.map((one) => {
    const budget = budgets.get(one.channel);
    const amount = BigInt(one.amount);
    const signature = hexToBytes(one.signature);
    if (!budget) throw new Error(`${one.channel} isn't a budget on the ledger`);
    if (budget.to !== file.party) throw new Error(`${one.channel} belongs to another party`);
    if (!verifyCommitment(budget.commitmentKey, file.network, one.channel, amount, signature)) {
      throw new Error(`${one.channel} has a signature that isn't its guest's`);
    }
    const unpaid = amount > budget.withdrawn ? amount - budget.withdrawn : 0n;
    const owed = unpaid < budget.balance ? unpaid : budget.balance;
    return { channel: one.channel, amount, signature, budget, owed };
  });
}

/** Anyone may do this, because the party contract can only pay the celebrant. */
export async function payCelebrant(
  payer: Keypair,
  party: string,
  totals: CheckedTotal[],
): Promise<Confirmed[]> {
  const unpaid = totals.filter(({ owed }) => owed > 0n);
  const sent: Confirmed[] = [];
  for (let start = 0; start < unpaid.length; start += BATCH_SIZE) {
    const items = itemsArg(unpaid.slice(start, start + BATCH_SIZE));
    sent.push(await submitContract(payer, invoke(party, "settle_all", [items])));
  }
  return sent;
}
