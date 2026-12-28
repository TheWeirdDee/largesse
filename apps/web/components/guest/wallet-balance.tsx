"use client";

import { formatDollars } from "@largesse/core/money";
import { useCallback, useEffect, useState } from "react";
import { copy } from "@/content/copy";
import { explorerAccount, shorten } from "@/lib/network";
import { Button } from "../button";

const words = copy.guest.ended.wallet;

type Reading = { kind: "reading" | "failed" } | { kind: "read"; dollars: bigint | null };

/**
 * What the guest's own account holds, asked from Stellar and not from our server. It's everything
 * in the account, so it can't say by itself that a refund arrived.
 */
export function WalletBalance({ address }: { address: string }) {
  const [reading, setReading] = useState<Reading>({ kind: "reading" });

  const read = useCallback(async () => {
    setReading({ kind: "reading" });
    try {
      const { dollarsOf } = await import("@/lib/stellar/budgets");
      setReading({ kind: "read", dollars: await dollarsOf(address) });
    } catch (error) {
      console.warn("The wallet's balance couldn't be read", error);
      setReading({ kind: "failed" });
    }
  }, [address]);
  useEffect(() => {
    void read();
  }, [read]);

  const line = {
    reading: () => words.reading,
    failed: () => words.failed,
    read: (dollars: bigint | null) =>
      dollars === null ? words.none : words.holds(formatDollars(dollars)),
  };
  return (
    <div className="mt-5 border-t border-ink/35 pt-4">
      <p role="status" className="text-lg font-[650]">
        {reading.kind === "read" ? line.read(reading.dollars) : line[reading.kind]()}
      </p>
      {reading.kind === "read" && reading.dollars !== null ? (
        <p className="small-print mt-1">{words.hint}</p>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-4">
        <a
          href={explorerAccount(address)}
          target="_blank"
          rel="noreferrer"
          className="typed link inline-flex min-h-11 items-center"
        >
          {shorten(address, 6)}
          <span className="sr-only">{copy.site.opensNew}</span>
        </a>
        {reading.kind === "reading" ? null : (
          <Button tone="bare" size="small" onClick={read}>
            {words.again}
          </Button>
        )}
      </div>
    </div>
  );
}
