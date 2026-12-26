import { dollars, formatAmount } from "@largesse/core";
import type { Keypair } from "@stellar/stellar-sdk";
import { commit, itemsArg, type Settling } from "../lib/channel.js";
import { balanceOf, createParty, join, token } from "../lib/party.js";
import { check } from "../lib/report.js";
import {
  type ContractEvent,
  cliKey,
  derivedKey,
  invoke,
  submitContract,
  TransactionFailed,
} from "../lib/stellar.js";

/** Who can settle, who can close, and whether one bad item can hurt the rest. */
await check("g06-authority", async () => {
  const deployer = cliKey("deployer");
  const settler = cliKey("settler");
  const celebrant = cliKey("recipient").publicKey();
  const [ada, tunde] = [derivedKey(deployer, "guest-0"), derivedKey(deployer, "guest-1")];
  const { party } = await createParty(celebrant, settler.publicKey());
  const adas = await join(party, ada, dollars(20n));
  const tundes = await join(party, tunde, dollars(20n));

  const call = (source: Keypair, fn: "settle_all" | "close_all", items: Settling[]) =>
    submitContract(source, invoke(party, fn, [itemsArg(items)]));
  const start = {
    celebrant: await balanceOf(celebrant),
    ada: await balanceOf(ada.publicKey()),
    tunde: await balanceOf(tunde.publicKey()),
  };
  const celebrantGained = async () => (await balanceOf(celebrant)) - start.celebrant;

  // Ada sprayed 15 but tries to close with the 1 she signed first.
  const old = commit(adas.key, adas.channel, dollars(1n));
  const latest = commit(adas.key, adas.channel, dollars(15n));
  let staleClose: { refused: boolean; hash: string | null; error: string };
  try {
    const accepted = await call(ada, "close_all", [old]);
    staleClose = { refused: false, hash: accepted.hash, error: "" };
  } catch (failure) {
    if (!(failure instanceof TransactionFailed)) throw failure;
    staleClose = { refused: true, hash: failure.hash, error: failure.message };
  }
  const afterRefusal = { gained: await celebrantGained(), held: await balanceOf(adas.channel) };

  // The same old commitment through settle_all: allowed, pays 1, refunds nothing.
  const settled = await call(tunde, "settle_all", [old]);
  const afterSettle = { gained: await celebrantGained(), held: await balanceOf(adas.channel) };

  // The settler closes with one forged item, one address that isn't a channel, and Ada's latest.
  const forged = { ...commit(adas.key, tundes.channel, dollars(20n)) };
  const notAChannel = { ...latest, channel: token() };
  const closed = await call(settler, "close_all", [forged, notAChannel, latest]);
  const afterClose = {
    gained: await celebrantGained(),
    adaRefund: (await balanceOf(ada.publicKey())) - start.ada,
    tundeHeld: await balanceOf(tundes.channel),
  };
  const skipped = closed.events
    .filter(({ topics }: ContractEvent) => topics[0] === "channel_skipped")
    .map(({ topics, data }) => ({ channel: topics[1], data }));

  // Closing twice, then Tunde's signed zero.
  const again = await call(settler, "close_all", [latest, commit(tundes.key, tundes.channel, 0n)]);
  const end = {
    gained: await celebrantGained(),
    tundeRefund: (await balanceOf(tunde.publicKey())) - start.tunde,
  };

  return {
    pass:
      staleClose.refused &&
      afterRefusal.gained === 0n &&
      afterRefusal.held === dollars(20n) &&
      afterSettle.gained === dollars(1n) &&
      afterSettle.held === dollars(19n) &&
      afterClose.gained === dollars(15n) &&
      afterClose.adaRefund === dollars(5n) &&
      afterClose.tundeHeld === dollars(20n) &&
      skipped.length === 2 &&
      end.gained === dollars(15n) &&
      end.tundeRefund === dollars(20n),
    party,
    guestClosesWithOldCommitment: staleClose,
    strangerSettlesOldCommitment: {
      hash: settled.hash,
      celebrantGained: formatAmount(afterSettle.gained),
      leftInChannel: formatAmount(afterSettle.held),
    },
    settlerClosesWithBadItems: {
      hash: closed.hash,
      skipped,
      celebrantGained: formatAmount(afterClose.gained),
      guestRefund: formatAmount(afterClose.adaRefund),
      untouchedChannel: formatAmount(afterClose.tundeHeld),
    },
    closesAgain: {
      hash: again.hash,
      celebrantGained: formatAmount(end.gained),
      zeroSprayRefund: formatAmount(end.tundeRefund),
    },
  };
});
