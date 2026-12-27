import { NETWORK } from "../network";
import { WalletError } from "./errors";
import { inWalletWindow } from "./wallet-window";

export interface Wallet {
  id: PasskeyChoice | "freighter" | "albedo" | "xbull";
  name: string;
  /** Opens in a window of its own, which browsers only allow straight after a tap. */
  popup: boolean;
  connect: () => Promise<string>;
  sign: (xdr: string, address: string) => Promise<string>;
}

/** Passkeys approve in another way than wallets do, and somebody else pays their fees. */
export const isPasskey = ({ id }: Wallet) => id.endsWith("Passkey");

export type PasskeyChoice = "yourPasskey" | "newPasskey" | "foundPasskey";

/** Each wallet reports a refusal in its own words, so this looks for the usual ones. */
function explain(error: unknown): WalletError {
  if (error instanceof WalletError) return error;
  const text = error instanceof Error ? error.message : JSON.stringify(error);
  if (/popup|pop-up|blocked|failed to open|not opened/i.test(text)) {
    return new WalletError("closed", text);
  }
  const refused = /reject|declin|den(y|ied)|cancel|not allowed/i.test(text);
  return new WalletError(refused ? "rejected" : "walletFailed", text);
}

/** Freighter follows the network its owner picked. The others are told ours with every request. */
async function onTestnet(): Promise<typeof import("@stellar/freighter-api")> {
  const api = await import("@stellar/freighter-api");
  const network = await api.getNetwork();
  if (network.networkPassphrase !== NETWORK.passphrase) throw new WalletError("network");
  return api;
}

const freighter: Wallet = {
  id: "freighter",
  name: "Freighter",
  popup: false,
  async connect() {
    const api = await import("@stellar/freighter-api");
    const { address, error } = await api.requestAccess();
    if (error || !address) throw explain(error ?? new Error("No address"));
    await onTestnet();
    return address;
  },
  async sign(xdr, address) {
    // Its owner may have switched since it was connected.
    const api = await onTestnet();
    const { signedTxXdr, error } = await api.signTransaction(xdr, {
      networkPassphrase: NETWORK.passphrase,
      address,
    });
    if (error || !signedTxXdr) throw explain(error ?? new Error("Not signed"));
    return signedTxXdr;
  },
};

const albedo: Wallet = {
  id: "albedo",
  name: "Albedo",
  popup: true,
  async connect() {
    const { default: api } = await import("@albedo-link/intent");
    try {
      return (await inWalletWindow(() => api.publicKey({}))).pubkey;
    } catch (error) {
      throw explain(error);
    }
  },
  async sign(xdr, address) {
    const { default: api } = await import("@albedo-link/intent");
    try {
      const request = { xdr, pubkey: address, network: "testnet", submit: false };
      return (await inWalletWindow(() => api.tx(request))).signed_envelope_xdr;
    } catch (error) {
      throw explain(error);
    }
  },
};

const xbull: Wallet = {
  id: "xbull",
  name: "xBull",
  popup: true,
  async connect() {
    const { xBullWalletConnect } = await import("@creit.tech/xbull-wallet-connect");
    const bridge = new xBullWalletConnect();
    try {
      return await inWalletWindow(() => bridge.connect());
    } catch (error) {
      throw explain(error);
    } finally {
      bridge.closeConnections();
    }
  },
  async sign(xdr, address) {
    const { xBullWalletConnect } = await import("@creit.tech/xbull-wallet-connect");
    const bridge = new xBullWalletConnect();
    try {
      const request = { xdr, publicKey: address, network: NETWORK.passphrase };
      return await inWalletWindow(() => bridge.sign(request));
    } catch (error) {
      throw explain(error);
    } finally {
      bridge.closeConnections();
    }
  },
};

/** These work in any browser. */
export const popupWallets: Wallet[] = [albedo, xbull];

/** Loads the wallets' own code early, so a tap never has to wait for it. */
export async function warmUp(): Promise<void> {
  await Promise.all([import("@albedo-link/intent"), import("@creit.tech/xbull-wallet-connect")]);
}

/** Freighter, if its extension answers. A browser without it takes two seconds to say so. */
export async function findFreighter(): Promise<Wallet | null> {
  const api = await import("@stellar/freighter-api");
  const { isConnected } = await api.isConnected();
  return isConnected ? freighter : null;
}
