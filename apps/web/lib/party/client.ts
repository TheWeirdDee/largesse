import type { PartyClient } from "./types";

/** Development without a relay runs on the browser stand-in, and every screen says so. */
export const isPreview =
  process.env.NODE_ENV === "development" && !process.env.NEXT_PUBLIC_RELAY_URL;

/** Null when there is no party server to talk to. */
export async function loadClient(): Promise<PartyClient | null> {
  if (process.env.NODE_ENV === "development" && isPreview) {
    const { previewClient } = await import("./preview");
    return previewClient;
  }
  return null;
}
