/**
 * Public facts about the network and the dollar the parties use. They are part of the app, so a
 * guest can take a budget back even when the party server can't be reached.
 */
export const NETWORK = {
  passphrase: "Test SDF Network ; September 2015",
  rpcUrl: "https://soroban-testnet.stellar.org",
  token: "CA2OJKDEXUDJJYH7NM6I2VLMSDVWROYTBBEG5RDE66CAAKVXVURIURUQ",
  horizonUrl: "https://horizon-testnet.stellar.org",
  assetCode: "USD",
  assetIssuer: "GCA7CXWIOXBTZLEWWJ7BRSUHAFRNQL4KEBGOWHV7KAW3QZQX74A3F7HI",
  channelWasm: "34c91b5730d88aba93ec8acf7a61447c1c42a717f44111a3bd06a4b71b0eeee7",
  testCelebrant: "GCSSDRJTPSLYXWY4PYMNKMPBO3JOZPB6PGYMUJXOQ7CA42X3E66MUW4K",
} as const;

/** Stellar's own faucet. It only exists on testnet, and gives anybody test lumens. */
export const FRIENDBOT_URL = "https://friendbot.stellar.org";

/** The code of this app, its server and its contract. */
export const SOURCE_URL = "https://github.com/TheWeirdDee/largesse";

const EXPLORER = "https://stellar.expert/explorer/testnet";

export const explorerTransaction = (hash: string) => `${EXPLORER}/tx/${hash}`;
/** The same transaction from Stellar's own Horizon server: every transfer in it, as data. */
export const horizonTransaction = (hash: string) =>
  `${NETWORK.horizonUrl}/transactions/${hash}/operations`;
export const explorerContract = (id: string) => `${EXPLORER}/contract/${id}`;
/** A passkey's account is a contract, and those have pages of their own. */
export const explorerAccount = (id: string) =>
  id.startsWith("C") ? explorerContract(id) : `${EXPLORER}/account/${id}`;

export const shorten = (value: string, keep = 6) =>
  value.length <= keep * 2 ? value : `${value.slice(0, keep)}…${value.slice(-keep)}`;
