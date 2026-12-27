import type { GuestTotal } from "@largesse/core/wire";
import { NETWORK } from "../network";
import type { Slip } from "./slips";

/** What the server last said it accepted, out of what this browser signed itself. */
export const provable = ({ marks, accepted }: Slip): bigint =>
  BigInt(marks?.acknowledged ?? accepted);

/**
 * A guest's own evidence, made from the slip in this browser and without asking the server. The
 * spraying key signs once more and stays here: the file has the signature, and never the key.
 */
export async function proofOf(slip: Slip, party: string, origin: string): Promise<GuestTotal> {
  const { totalSigner } = await import("../stellar/budgets");
  const { channel, funder, deposit, openHash } = slip;
  const amount = provable(slip);
  return {
    network: NETWORK.passphrase,
    party,
    token: NETWORK.token,
    totals: [
      { channel, amount: String(amount), signature: totalSigner(slip.key, channel)(amount) },
    ],
    guest: {
      channel,
      funder,
      deposit,
      openHash,
      recover: `${origin}/recover?budget=${channel}`,
    },
  };
}
