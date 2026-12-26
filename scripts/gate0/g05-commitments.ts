import { bytesToHex, commitmentBytes, dollars, formatAmount } from "@largesse/core";
import { Keypair } from "@stellar/stellar-sdk";
import { commit, openChannel, type Settling } from "../lib/channel.js";
import { check, earlier } from "../lib/report.js";
import {
  cliKey,
  invoke,
  PASSPHRASE,
  read,
  sc,
  submitContract,
  TransactionFailed,
} from "../lib/stellar.js";

const funder = cliKey("funder1");
const recipient = cliKey("recipient");

await check("g05-commitments", async () => {
  const token = earlier("g03-dollar", "tokenContract");
  const balanceOf = async (address: string): Promise<bigint> =>
    read(funder.publicKey(), token, "balance", [sc.address(address)]);
  const open = async () => {
    const key = Keypair.random();
    const { channel } = await openChannel({
      token,
      funder,
      commitmentKey: key,
      to: recipient.publicKey(),
      deposit: dollars(20n),
      waitLedgers: 100,
    });
    return { key, channel };
  };
  const close = (channel: string, { amount, signature }: Settling) =>
    submitContract(recipient, invoke(channel, "close", [sc.i128(amount), sc.bytes(signature)]));
  /** Runs a call that must be refused, and proves the channel kept its money. */
  const refused = async (channel: string, item: Settling) => {
    let error = "";
    try {
      await close(channel, item);
    } catch (failure) {
      if (!(failure instanceof TransactionFailed)) throw failure;
      error = `${failure.stage}: ${failure.message}`;
    }
    const kept = await balanceOf(channel);
    return {
      pass: error !== "" && kept === dollars(20n),
      error,
      channel,
      kept: formatAmount(kept),
    };
  };

  // Lifecycle: three running totals, one close.
  const main = await open();
  const amounts = [1n, 3n, 7n].map(dollars);
  const compared = [];
  for (const amount of [0n, ...amounts, dollars(20n) - 1n]) {
    const ours = commitmentBytes(PASSPHRASE, main.channel, amount);
    const theirs: Uint8Array = await read(funder.publicKey(), main.channel, "prepare_commitment", [
      sc.i128(amount),
    ]);
    compared.push({ amount: formatAmount(amount), equal: bytesToHex(ours) === bytesToHex(theirs) });
  }
  const before = {
    funder: await balanceOf(funder.publicKey()),
    recipient: await balanceOf(recipient.publicKey()),
  };
  const [first, second, third] = amounts.map((amount) => commit(main.key, main.channel, amount));
  if (!first || !second || !third) throw new Error("Expected three commitments");
  const closed = await close(main.channel, third);
  const paid = (await balanceOf(recipient.publicKey())) - before.recipient;
  const refunded = (await balanceOf(funder.publicKey())) - before.funder;

  // Stale: 3 after 7 was closed.
  const stale = await close(main.channel, second);
  const afterStale = (await balanceOf(recipient.publicKey())) - before.recipient;

  const oversized = await open();
  const wrongSigner = await open();
  const wrongChannel = await open();
  const unsignedZero = await open();
  const adversarial = {
    stale: {
      pass: afterStale === paid,
      hash: stale.hash,
      extraPaid: formatAmount(afterStale - paid),
    },
    oversized: await refused(
      oversized.channel,
      commit(oversized.key, oversized.channel, dollars(20n) + 1n),
    ),
    wrongSigner: await refused(
      wrongSigner.channel,
      commit(Keypair.random(), wrongSigner.channel, dollars(7n)),
    ),
    wrongChannel: await refused(wrongChannel.channel, {
      ...commit(wrongChannel.key, main.channel, dollars(7n)),
    }),
    unsignedZero: await refused(unsignedZero.channel, {
      channel: unsignedZero.channel,
      amount: 0n,
      signature: new Uint8Array(64),
    }),
  };

  // A guest who never sprayed: the signed zero returns everything.
  const zeroBefore = await balanceOf(funder.publicKey());
  const zero = await close(
    unsignedZero.channel,
    commit(unsignedZero.key, unsignedZero.channel, 0n),
  );
  const zeroRefund = (await balanceOf(funder.publicKey())) - zeroBefore;

  return {
    pass:
      compared.every(({ equal }) => equal) &&
      paid === dollars(7n) &&
      refunded === dollars(13n) &&
      zeroRefund === dollars(20n) &&
      Object.values(adversarial).every(({ pass }) => pass),
    bytesEqualPrepareCommitment: compared,
    channel: main.channel,
    closeHash: closed.hash,
    closeMs: closed.confirmMs,
    paid: formatAmount(paid),
    refunded: formatAmount(refunded),
    adversarial,
    signedZero: { hash: zero.hash, refunded: formatAmount(zeroRefund) },
  };
});
