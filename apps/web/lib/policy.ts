import { FRIENDBOT_URL, NETWORK } from "./network";

export const ALBEDO_URL = "https://albedo.link";

/**
 * What a page of ours may load, run and talk to. The browser keeps the keys of a guest's budget and
 * of a host's party, so no script may run that this server didn't put on the page: each answer has
 * a number of its own, and only scripts that carry it count, with those they load themselves.
 */
export function policyFor(nonce: string, relay: string, isDevelopment: boolean): string {
  const live = relay.replace(/^http/, "ws");
  const rules: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": [
      `'nonce-${nonce}'`,
      "'strict-dynamic'",
      // React's own messages while developing.
      ...(isDevelopment ? ["'unsafe-eval'"] : []),
    ],
    // React and the animations place things with style attributes, which can't carry the number.
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:"],
    "font-src": ["'self'"],
    "connect-src": [
      "'self'",
      relay,
      live,
      NETWORK.rpcUrl,
      NETWORK.horizonUrl,
      FRIENDBOT_URL,
      ...(isDevelopment ? ["ws:"] : []),
    ],
    // The wallets open windows of their own. Albedo can also answer from a frame.
    "frame-src": [ALBEDO_URL],
    "frame-ancestors": ["'none'"],
    "object-src": ["'none'"],
    "base-uri": ["'none'"],
    "form-action": ["'self'"],
  };
  return Object.entries(rules)
    .map(([name, sources]) => `${name} ${sources.join(" ")}`)
    .join("; ");
}
