/** Public facts about the network and the dollar the party is paid in. No secrets belong here. */
export const HORIZON_URL = "https://horizon-testnet.stellar.org";

export const DOLLAR = {
  code: "USD",
  issuer: "GCA7CXWIOXBTZLEWWJ7BRSUHAFRNQL4KEBGOWHV7KAW3QZQX74A3F7HI",
} as const;

export const explorerTransaction = (hash: string) =>
  `https://stellar.expert/explorer/testnet/tx/${hash}`;

export const explorerContract = (id: string) =>
  `https://stellar.expert/explorer/testnet/contract/${id}`;

export const shorten = (value: string, keep = 6) =>
  value.length <= keep * 2 ? value : `${value.slice(0, keep)}…${value.slice(-keep)}`;
