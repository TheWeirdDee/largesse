import { dollars } from "@largesse/core";
import { token } from "../lib/party.js";
import { check, percentile } from "../lib/report.js";
import { cliKey, invoke, sc, submitContract } from "../lib/stellar.js";

const TRANSFERS = 10;

/** What a flick would cost in time if each one were an ordinary payment. */
await check("g09-baseline", async () => {
  const funder = cliKey("funder1");
  const args = [
    sc.address(funder.publicKey()),
    sc.address(cliKey("recipient").publicKey()),
    sc.i128(dollars(1n)),
  ];
  const transfers = [];
  for (let i = 0; i < TRANSFERS; i++) {
    const started = performance.now();
    const sent = await submitContract(funder, invoke(token(), "transfer", args));
    transfers.push({
      hash: sent.hash,
      confirmMs: sent.confirmMs,
      totalMs: Math.round(performance.now() - started),
    });
  }
  const confirm = transfers.map(({ confirmMs }) => confirmMs);
  const total = transfers.map(({ totalMs }) => totalMs);
  return {
    pass: true,
    method: "Sequential SAC transfers. confirmMs is send to confirmed, totalMs adds simulation.",
    medianConfirmMs: percentile(confirm, 0.5),
    p95ConfirmMs: percentile(confirm, 0.95),
    medianTotalMs: percentile(total, 0.5),
    p95TotalMs: percentile(total, 0.95),
    transfers,
  };
});
