import { NETWORK } from "../network";

interface HorizonAccount {
  balances: { asset_code?: string; asset_issuer?: string }[];
}

/**
 * Whether an account holds a dollar with our dollar's name from another issuer. Its owner has good
 * reason to think everything is set up. This only words a hint, so not knowing counts as no.
 */
export async function hasOtherDollar(address: string): Promise<boolean> {
  try {
    const reply = await fetch(`${NETWORK.horizonUrl}/accounts/${address}`);
    if (!reply.ok) return false;
    const { balances }: HorizonAccount = await reply.json();
    return balances.some(
      ({ asset_code: code, asset_issuer: issuer }) =>
        code === NETWORK.assetCode && issuer !== NETWORK.assetIssuer,
    );
  } catch (error) {
    console.warn("Couldn't look for other dollars", error);
    return false;
  }
}
