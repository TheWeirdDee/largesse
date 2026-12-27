import { relay } from "./relay";
import { hostTokens, type Seat, type Slip, slips } from "./slips";

export interface Person {
  name: string;
  place: string | null;
}

const loadStellar = () => import("../stellar/budgets");

/**
 * Keys a demo budget was asked for with. When the answer got lost, asking again with the same key
 * finds the same budget, and a new key would open another one.
 */
const asked = new Map<string, ReturnType<typeof import("../stellar/budgets").newSprayKey>>();

/** The parts of a slip that don't depend on who pays for the budget. */
export const blankSlip = (
  party: { code: string; name: string },
  seat: Seat,
  person: Person,
  key: string,
) => ({
  code: party.code,
  seat,
  party: party.name,
  key,
  ...person,
  startedAt: Date.now(),
  guest: null,
  accepted: "0",
  unsent: [],
});

/** Opens a budget that Largesse pays for. Only demo parties have those. */
export async function fundDemoSeat(
  party: { code: string; name: string },
  seat: Seat,
  person: Person,
): Promise<Slip> {
  const { newSprayKey } = await loadStellar();
  const place = `${party.code}.${seat}`;
  const key = asked.get(place) ?? newSprayKey();
  asked.set(place, key);
  const { channel, deposit, hash } = await relay.fundDemoGuest(party.code, key.publicKey);
  const slip: Slip = {
    ...blankSlip(party, seat, person, key.secret),
    channel,
    deposit,
    funder: null,
    demo: true,
    openHash: hash,
  };
  slips.save(slip);
  asked.delete(place);
  return slip;
}

/** Has the party server check a budget on Stellar and add its guest to the party. */
export async function registerSlip(slip: Slip): Promise<Slip> {
  const { totalSigner } = await loadStellar();
  const { channel, name, place, openHash } = slip;
  const signature = totalSigner(slip.key, channel)(0n);
  const { id } = await relay.join(slip.code, { channel, name, place, openHash, signature });
  const ready = { ...slip, guest: id };
  slips.save(ready);
  return ready;
}

export type DemoStep = "party" | "budgets" | "checking";
export const DEMO_SEATS = ["0", "1"] as const;
const DEMO_PARTY = "Demo party";

/**
 * Opens a demo party with two funded guests. Calling it again with the same token picks up where
 * the last attempt stopped, so a retry never opens a third budget.
 */
export async function openDemo(
  token: string,
  names: readonly [string, string],
  onStep: (step: DemoStep) => void,
): Promise<string> {
  onStep("party");
  const { code } = await relay.startDemo(token);
  hostTokens.save(code, token);
  onStep("budgets");
  const opened = await Promise.all(
    DEMO_SEATS.map(
      async (seat, i) =>
        slips.find(code, seat) ??
        (await fundDemoSeat({ code, name: DEMO_PARTY }, seat, {
          name: names[i] ?? "",
          place: null,
        })),
    ),
  );
  onStep("checking");
  await Promise.all(opened.map((slip) => (slip.guest ? slip : registerSlip(slip))));
  return code;
}
