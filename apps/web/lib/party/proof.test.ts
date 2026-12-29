import { hexToBytes } from "@largesse/core";
import { verifyCommitment } from "@largesse/core/verify";
import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { NETWORK } from "../network";
import { proofOf } from "./proof";
import type { Slip } from "./slips";

const key = Keypair.random();
const channel = StrKey.encodeContract(new Uint8Array(32).fill(4));
const slip: Slip = {
  code: "BKT4WX",
  seat: "me",
  party: "Mama turns 60",
  channel,
  key: key.secret(),
  deposit: "500000000",
  funder: Keypair.random().publicKey(),
  demo: false,
  name: "Ada",
  place: "Houston",
  openHash: "ab".repeat(32),
  startedAt: 1,
  guest: "7",
  accepted: "50000000",
  unsent: [{ note: 20, total: "250000000", signature: "never accepted" }],
};

describe("a guest's own signed total", () => {
  it("covers what was accepted, with a signature the network would take", async () => {
    const { totals, guest, network } = await proofOf(slip, "C", "https://largesse.test");
    const [one] = totals;
    expect(totals).toHaveLength(1);
    expect(one).toMatchObject({ channel, amount: "50000000" });
    const signature = hexToBytes(one?.signature ?? "");
    const publicKey = key.rawPublicKey();
    expect(
      verifyCommitment(
        Buffer.from(publicKey).toString("hex"),
        network,
        channel,
        50_000_000n,
        signature,
      ),
    ).toBe(true);
    expect(network).toBe(NETWORK.passphrase);
    expect(guest.recover).toBe(`https://largesse.test/app/recover?budget=${channel}`);
  });

  it("keeps the highest total the server ever acknowledged, whatever it says now", async () => {
    const marks = { signed: "300000000", acknowledged: "250000000" };
    const { totals } = await proofOf({ ...slip, marks }, "C", "");
    expect(totals[0]?.amount).toBe("250000000");
  });

  it("holds no key, no name and none of the notes that never arrived", async () => {
    const text = JSON.stringify(await proofOf(slip, "C", ""));
    for (const secret of [slip.key, slip.name, "Houston", slip.guest, "never accepted"]) {
      expect(text).not.toContain(`"${secret}"`);
    }
  });
});
