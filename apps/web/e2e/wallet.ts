import type { BrowserContext } from "@playwright/test";
import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";
import { NETWORK } from "../lib/network";

interface WalletMessage {
  type: string;
  transactionXdr?: string;
}

/**
 * Stands in for the Freighter extension, which can't be installed in a test browser. It answers the
 * same window messages and signs with a real testnet key, so everything behind it is real.
 */
export class TestWallet {
  readonly address: string;
  /** Transactions it was asked to sign. */
  asked = 0;
  declines = false;
  /** What happens in the world while its owner is still reading. */
  meanwhile: () => Promise<void> = async () => {};
  /** What its owner picked in its menu. */
  network: string = NETWORK.passphrase;

  constructor(private readonly key: Keypair = Keypair.random()) {
    this.address = key.publicKey();
  }

  sign(xdr: string): string {
    const tx = TransactionBuilder.fromXDR(xdr, NETWORK.passphrase);
    tx.sign(this.key);
    return tx.toXDR();
  }

  async #answer({ type, transactionXdr }: WalletMessage): Promise<object> {
    switch (type) {
      case "REQUEST_CONNECTION_STATUS":
        return { isConnected: true };
      case "REQUEST_ALLOWED_STATUS":
        return { isAllowed: true };
      case "REQUEST_ACCESS":
      case "REQUEST_PUBLIC_KEY":
        return { publicKey: this.address };
      case "REQUEST_NETWORK_DETAILS":
        return {
          networkDetails: { network: "TESTNET", networkPassphrase: this.network },
        };
      case "SUBMIT_TRANSACTION":
        this.asked++;
        await this.meanwhile();
        if (this.declines) return { apiError: { code: -4, message: "User declined access" } };
        return { signedTransaction: this.sign(transactionXdr ?? ""), signerAddress: this.address };
      default:
        throw new Error(`The test wallet doesn't know ${type}`);
    }
  }

  async installIn(context: BrowserContext) {
    await context.exposeFunction("answerForWallet", (message: WalletMessage) =>
      this.#answer(message),
    );
    await context.addInitScript(() => {
      window.addEventListener("message", async ({ source, data }) => {
        if (source !== window || data?.source !== "FREIGHTER_EXTERNAL_MSG_REQUEST") return;
        const answer = await Reflect.get(window, "answerForWallet")(data);
        const reply = { source: "FREIGHTER_EXTERNAL_MSG_RESPONSE", messagedId: data.messageId };
        window.postMessage({ ...reply, ...answer }, window.location.origin);
      });
    });
  }
}
