import { bytesToHex, dollars, formatAmount } from "@largesse/core";
import { Keypair } from "@stellar/stellar-sdk";
import {
  artifact,
  commit,
  deploy,
  itemsArg,
  openChannel,
  uploadWasm,
  wasmHash,
} from "../lib/channel.js";
import { fundGuests, inGroups } from "../lib/guests.js";
import { check, earlier } from "../lib/report.js";
import {
  assetOf,
  cliKey,
  invoke,
  read,
  sc,
  submitContract,
  TransactionFailed,
} from "../lib/stellar.js";

/**
 * Batch sizes to close in one transaction. Without arguments: the PRD's list, where every fifth
 * guest never sprays. With arguments: those sizes, where every guest sprays and gets a refund,
 * which is the most expensive case.
 */
const WORST_CASE = process.argv.length > 2;
const SIZES = WORST_CASE ? process.argv.slice(2).map(Number) : [1, 5, 10, 20];
const DEPOSIT = dollars(20n);
const OPEN_AT_ONCE = 8;

/** The recipient of every channel is the party contract, and every guest is a separate account. */
await check(WORST_CASE ? "g06-batch-limit" : "g06-batch", async () => {
  const deployer = cliKey("deployer");
  const settler = cliKey("settler");
  const celebrant = cliKey("recipient").publicKey();
  const token = earlier("g03-dollar", "tokenContract");
  const asset = assetOf(earlier("g03-dollar", "issuer"));
  const balanceOf = async (address: string): Promise<bigint> =>
    read(deployer.publicKey(), token, "balance", [sc.address(address)]);

  const wasm = artifact("party");
  await uploadWasm(deployer, wasm);
  const guests = await fundGuests(deployer, cliKey("issuer"), asset, Math.max(...SIZES), "100");

  const runs = [];
  for (const size of SIZES) {
    const created = await deploy(deployer, wasmHash(wasm), [
      sc.address(celebrant),
      sc.address(token),
      sc.address(settler.publicKey()),
      sc.bytes(wasmHash(artifact("channel"))),
    ]);
    const party = String(created.returnValue);
    const channels = await inGroups(guests.slice(0, size), OPEN_AT_ONCE, async (funder, i) => {
      const key = Keypair.random();
      const { channel, opened } = await openChannel({
        token,
        funder,
        commitmentKey: key,
        to: party,
        deposit: DEPOSIT,
        waitLedgers: 100,
      });
      const neverSprays = !WORST_CASE && i % 5 === 4;
      const amount = neverSprays ? 0n : dollars(BigInt((i % 7) + 1));
      return { funder, item: commit(key, channel, amount), openMs: opened.confirmMs };
    });
    const total = channels.reduce((sum, { item }) => sum + item.amount, 0n);
    const celebrantBefore = await balanceOf(celebrant);
    const fundersBefore = await inGroups(channels, OPEN_AT_ONCE, ({ funder }) =>
      balanceOf(funder.publicKey()),
    );
    try {
      const closed = await submitContract(
        settler,
        invoke(party, "close_all", [itemsArg(channels.map(({ item }) => item))]),
      );
      const paid = (await balanceOf(celebrant)) - celebrantBefore;
      const refundsRight = await inGroups(channels, OPEN_AT_ONCE, async ({ funder, item }, i) => {
        const refund = (await balanceOf(funder.publicKey())) - (fundersBefore[i] ?? 0n);
        return refund === DEPOSIT - item.amount;
      });
      const closedEvents = closed.events.filter(({ topics }) => topics[0] === "channel_closed");
      runs.push({
        size,
        settled: true,
        correct: paid === total && refundsRight.every(Boolean) && closedEvents.length === size,
        party,
        partyHash: created.hash,
        closeHash: closed.hash,
        closeMs: closed.confirmMs,
        paid: formatAmount(paid),
        refundsRight: refundsRight.filter(Boolean).length,
        fee: closed.feeCharged,
        eventBytes: closed.eventBytes,
        resources: closed.resources,
      });
    } catch (failure) {
      if (!(failure instanceof TransactionFailed)) throw failure;
      runs.push({
        size,
        settled: false,
        correct: (await balanceOf(celebrant)) === celebrantBefore,
        party,
        stage: failure.stage,
        error: failure.message,
        closeHash: failure.hash,
      });
    }
  }
  const settledSizes = runs.filter(({ settled }) => settled).map(({ size }) => size);
  return {
    pass: settledSizes.length > 0 && runs.every(({ correct }) => correct),
    partyWasmHash: bytesToHex(wasmHash(wasm)),
    largestSettled: Math.max(0, ...settledSizes),
    runs,
  };
});
