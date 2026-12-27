/** Asks for a settlement that already happened, in every way there is, and watches the money. */
import {
  BATCH_SIZE,
  formatDollars,
  type NetworkReply,
  readBudgets,
  type SignedTotals,
} from "@largesse/core";
import { type Keypair, TransactionBuilder } from "@stellar/stellar-sdk";
import { itemsArg } from "./channel.js";
import type { RelayClient } from "./relay.js";
import { findAccount, horizon, invoke, PASSPHRASE, server, submitContract } from "./stellar.js";
import { checkTotals } from "./totals.js";

export interface SettledParty {
  code: string;
  contract: string;
  hostToken: string;
  transactions: string[];
  celebrant: string;
  guests: { channel: string; wallet: Keypair }[];
}

/** Long enough for three ledgers, so a transfer that was on its way would have landed. */
const WATCH_MS = 20_000;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Sends a transaction that was applied, exactly as it was, until the network says no for good.
 * For the first moments it only says to try again later.
 */
async function sendAgain(hash: string) {
  const found = await server.getTransaction(hash);
  if (found.status !== "SUCCESS") throw new Error(`${hash} isn't in the ledger`);
  const same = TransactionBuilder.fromXDR(found.envelopeXdr.toXDR("base64"), PASSPHRASE);
  const answers: string[] = [];
  while (answers.length < 20) {
    const { status, errorResult } = await server.sendTransaction(same);
    answers.push(errorResult ? `${status} ${errorResult.result.type}` : status);
    if (status === "ERROR") break;
    await sleep(WATCH_MS / 2);
  }
  return { hash, answers };
}

/** What an account holds, and how many times the ledger has put dollars in it. */
async function account(network: NetworkReply, address: string) {
  const found = await findAccount(address);
  const line = found?.balances.find(
    (one) => "asset_issuer" in one && one.asset_issuer === network.assetIssuer,
  );
  const effects = await horizon.effects().forAccount(address).limit(200).call();
  const credits = effects.records.filter(({ type }) => type === "account_credited").length;
  return { dollars: line?.balance ?? null, credits };
}

async function standing(network: NetworkReply, party: SettledParty) {
  const { budgets, balances, latestLedger } = await readBudgets(server, network.token, [
    ...party.guests.map(({ channel }) => channel),
    party.contract,
  ]);
  const guests = [];
  for (const { channel, wallet } of party.guests) {
    const budget = budgets.get(channel);
    if (!budget) throw new Error("A budget is missing");
    guests.push({
      budget: channel,
      collected: formatDollars(budget.withdrawn),
      leftInBudget: formatDollars(budget.balance),
      wallet: wallet.publicKey(),
      ...(await account(network, wallet.publicKey())),
    });
  }
  return {
    ledger: latestLedger,
    money: {
      celebrant: { address: party.celebrant, ...(await account(network, party.celebrant)) },
      heldByParty: formatDollars(balances.get(party.contract) ?? 0n),
      guests,
    },
  };
}

export async function askAgain(relay: RelayClient, network: NetworkReply, party: SettledParty) {
  const before = await standing(network, party);
  const path = `/parties/${party.code}`;
  const host = (action: "end" | "retry") =>
    relay.call<{ ok: boolean }>(path, { do: action }, party.hostToken);
  const answers = await Promise.all([host("end"), host("end"), host("end"), host("retry")]);

  // A guest doing what anyone may: collect every signed total again, and have it paid out.
  const file = await relay.call<SignedTotals>(`${path}/totals`, undefined, party.hostToken);
  const payer = party.guests[0]?.wallet;
  if (!payer) throw new Error("There is no guest to ask");
  const totals = await checkTotals(file);
  const collected: string[] = [];
  for (let start = 0; start < totals.length; start += BATCH_SIZE) {
    const items = itemsArg(totals.slice(start, start + BATCH_SIZE));
    const { hash } = await submitContract(payer, invoke(party.contract, "settle_all", [items]));
    collected.push(hash);
  }
  const paidOut = await submitContract(payer, invoke(party.contract, "pay_out", []));
  const settlementSentAgain = await Promise.all(party.transactions.map(sendAgain));

  await sleep(WATCH_MS);
  const after = await standing(network, party);
  return {
    hostRequests: { sent: ["end", "end", "end", "retry"], answers: answers.map(({ ok }) => ok) },
    askedByAGuest: { settle_all: collected, pay_out: paidOut.hash },
    settlementSentAgain,
    before,
    after,
    nothingMoved: JSON.stringify(before.money) === JSON.stringify(after.money),
  };
}
