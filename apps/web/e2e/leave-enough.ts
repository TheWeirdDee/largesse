import type { AllowancesReply } from "@largesse/core/wire";

/** What all of these tests together can use, with some to spare. */
const FOR_THE_TESTS = 100;

/**
 * New accounts come out of the same daily total as everybody else's. The tests once used it up on
 * the deployed server, and for hours nobody could set up a wallet. So they don't start when more
 * than half would be gone afterwards. A server of your own is the place to repeat them.
 */
export default async function leaveEnough() {
  const relay = process.env.E2E_RELAY_URL ?? "http://localhost:8787";
  const response = await fetch(`${relay}/allowances`);
  if (!response.ok) throw new Error(`${relay} doesn't say what is left for today`);
  const allowances: AllowancesReply = JSON.parse(await response.text());
  for (const kind of ["wallets", "passkeys"] as const) {
    const { left, limit } = allowances[kind];
    if (left - FOR_THE_TESTS >= limit / 2) continue;
    throw new Error(
      `Only ${left} of ${limit} grants for ${kind} are left at ${relay}. Not testing`,
    );
  }
}
