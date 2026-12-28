/**
 * What a party server can still give away today, and what is in its accounts. It asks the server
 * and the ledger only, and needs no key: `pnpm --filter @largesse/scripts allowances <address...>`
 */
import type { AllowancesReply } from "@largesse/core/wire";
import { StrKey } from "@stellar/stellar-sdk";
import { findAccount } from "./lib/stellar.js";

const [relay, ...addresses] = process.argv.slice(2);
if (!relay) throw new Error("Which server?");
const response = await fetch(`${relay}/allowances`);
if (!response.ok) throw new Error(`${relay}/allowances: ${response.status}`);
const allowances: AllowancesReply = JSON.parse(await response.text());
for (const [name, { left, limit, nextAt }] of Object.entries(allowances)) {
  const next = nextAt === null ? "" : `, next one free at ${new Date(nextAt).toISOString()}`;
  console.log(`${name}: ${left} of ${limit} left${next}`);
}

for (const address of addresses) {
  if (!StrKey.isValidEd25519PublicKey(address)) throw new Error(`${address} is not an account`);
  const account = await findAccount(address);
  const holds = account?.balances.map((one) => {
    const code = "asset_code" in one ? one.asset_code : one.asset_type === "native" ? "XLM" : "?";
    return `${one.balance} ${code}`;
  });
  console.log(address, holds?.join(", ") ?? "doesn't exist");
}
