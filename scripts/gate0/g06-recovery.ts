import { dollars, formatAmount } from "@largesse/core";
import { balanceOf, createParty, join } from "../lib/party.js";
import { check } from "../lib/report.js";
import {
  cliKey,
  derivedKey,
  invoke,
  server,
  submitContract,
  TransactionFailed,
} from "../lib/stellar.js";

const WAIT_LEDGERS = 100;

/** Nobody ever settles. The guest gets the budget back with nothing but their own wallet. */
await check("g06-recovery", async () => {
  const guest = derivedKey(cliKey("deployer"), "guest-2");
  const { party } = await createParty(
    cliKey("recipient").publicKey(),
    cliKey("settler").publicKey(),
  );
  const { channel } = await join(party, guest, dollars(20n), WAIT_LEDGERS);
  const before = await balanceOf(guest.publicKey());

  const started = await submitContract(guest, invoke(channel, "close_start", []));
  let earlyError = "";
  try {
    await submitContract(guest, invoke(channel, "refund", []));
  } catch (failure) {
    if (!(failure instanceof TransactionFailed)) throw failure;
    earlyError = failure.message;
  }

  const ready = started.ledger + WAIT_LEDGERS;
  let ledger = started.ledger;
  while (ledger < ready) {
    await new Promise((resolve) => setTimeout(resolve, (ready - ledger + 1) * 5000));
    ledger = (await server.getLatestLedger()).sequence;
  }
  const refunded = await submitContract(guest, invoke(channel, "refund", []));
  const returned = (await balanceOf(guest.publicKey())) - before;
  return {
    pass: earlyError !== "" && returned === dollars(20n),
    channel,
    closeStartHash: started.hash,
    closeStartLedger: started.ledger,
    earlyRefund: earlyError,
    refundHash: refunded.hash,
    refundLedger: refunded.ledger,
    returned: formatAmount(returned),
  };
});
