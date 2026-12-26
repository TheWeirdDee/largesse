import { type Asset, type Keypair, Operation } from "@stellar/stellar-sdk";
import { derivedKey, horizon, submitClassic } from "./stellar.js";

/** A transaction carries at most 20 signatures: 17 guests, the funder and the issuer fit. */
const GUESTS_PER_TRANSACTION = 17;

/** Creates distinct funded guest accounts from the deployer's own balance, without Friendbot. */
export async function fundGuests(
  deployer: Keypair,
  issuer: Keypair,
  asset: Asset,
  count: number,
  dollarsEach: string,
): Promise<Keypair[]> {
  const guests = Array.from({ length: count }, (_, i) => derivedKey(deployer, `guest-${i}`));
  const known = await Promise.all(
    guests.map((guest) =>
      horizon.loadAccount(guest.publicKey()).then(
        () => true,
        (error: { response?: { status?: number } }) => {
          if (error.response?.status === 404) return false;
          throw error;
        },
      ),
    ),
  );
  for (let start = 0; start < count; start += GUESTS_PER_TRANSACTION) {
    const group = guests.slice(start, start + GUESTS_PER_TRANSACTION);
    const fresh = group.filter((_, i) => !known[start + i]);
    const operations = [
      ...fresh.flatMap((guest) => [
        Operation.createAccount({ destination: guest.publicKey(), startingBalance: "20" }),
        Operation.changeTrust({ asset, source: guest.publicKey() }),
      ]),
      ...group.map((guest) =>
        Operation.payment({
          destination: guest.publicKey(),
          asset,
          amount: dollarsEach,
          source: issuer.publicKey(),
        }),
      ),
    ];
    await submitClassic(deployer, operations, [issuer, ...fresh]);
  }
  return guests;
}

/** Runs work in small groups, so a batch doesn't flood the public RPC. */
export async function inGroups<T, R>(
  items: T[],
  size: number,
  work: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  for (let start = 0; start < items.length; start += size) {
    const group = items.slice(start, start + size);
    results.push(...(await Promise.all(group.map((item, i) => work(item, start + i)))));
  }
  return results;
}
