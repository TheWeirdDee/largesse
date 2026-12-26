import type { WireParty } from "@largesse/core/wire";
import type { Metadata } from "next";
import { cache } from "react";
import { copy } from "@/content/copy";
import { cleanCode } from "./codes";
import { RELAY_URL } from "./relay";

/** A guest's page shouldn't wait longer than this. Their browser asks again anyway. */
const PATIENCE_MS = 2500;

/**
 * What a party looks like at the moment somebody opens its page, so the page can show it before
 * any script has run. Null when there is nothing to show yet: the browser finds out why.
 */
export const lookAt = cache(async (code: string): Promise<WireParty | null> => {
  try {
    const response = await fetch(`${RELAY_URL}/parties/${encodeURIComponent(code)}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(PATIENCE_MS),
    });
    return response.ok ? await response.json() : null;
  } catch (error) {
    console.warn("Couldn't look at a party ahead of time", String(error));
    return null;
  }
});

/** The title and text a shared link shows in a chat. */
export async function partyMetadata(code: string, fallback: string): Promise<Metadata> {
  const party = await lookAt(cleanCode(code));
  if (!party) return { title: fallback };
  return {
    title: party.name,
    description: copy.guest.preview(party.hostName, party.celebrantName),
    // Anybody with the link may come in, but a search engine isn't a guest.
    robots: { index: false },
  };
}
