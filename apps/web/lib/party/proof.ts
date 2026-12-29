import type { GuestTotal } from "@largesse/core/wire";
import { copy } from "@/content/copy";
import { NETWORK } from "../network";
import type { Slip } from "./slips";

/**
 * What the server last told this browser it accepted, out of what this browser signed itself. It
 * told it over the connection and signed nothing, so nobody else can be shown that it did.
 */
export const provable = ({ marks, accepted }: Slip): bigint =>
  BigInt(marks?.acknowledged ?? accepted);

/**
 * A guest's own evidence, made from the slip in this browser and without asking the server. The
 * spraying key signs once more and stays here: the file has the signature, and never the key. It
 * proves what the guest signed for, not that the server accepted it.
 */
export async function proofOf(slip: Slip, party: string, origin: string): Promise<GuestTotal> {
  const { totalSigner } = await import("../stellar/budgets");
  const { channel, funder, deposit, openHash } = slip;
  const amount = provable(slip);
  return {
    about: copy.guest.spray.proofAbout,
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
      recover: `${origin}/app/recover?budget=${channel}`,
    },
  };
}
