import { WalletError } from "./errors";

const LOOK_MS = 400;
/** A wallet's answer can arrive just after its window is gone. */
const LAST_WORD_MS = 1500;

/**
 * Runs something that opens a wallet in a window. Wallet libraries wait for an answer and nothing
 * else, so a blocked window, or one somebody closes, would leave the guest waiting for ever.
 */
export function inWalletWindow<T>(ask: () => Promise<T>): Promise<T> {
  const open = window.open;
  let looking: ReturnType<typeof setInterval> | undefined;
  const outcome = new Promise<T>((resolve, reject) => {
    // Only the window that this request opens is watched. After that the browser's own is back.
    window.open = (...request) => {
      window.open = open;
      const opened = open.apply(window, request);
      if (opened) {
        looking = setInterval(() => {
          if (!opened.closed) return;
          clearInterval(looking);
          setTimeout(
            () => reject(new WalletError("rejected", "The window was closed")),
            LAST_WORD_MS,
          );
        }, LOOK_MS);
      } else {
        reject(new WalletError("closed", "The browser blocked the window"));
      }
      return opened;
    };
    ask().then(resolve, reject);
  });
  return outcome.finally(() => {
    window.open = open;
    clearInterval(looking);
  });
}
