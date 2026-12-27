"use client";

import { ChevronRight } from "lucide-react";
import { useState } from "react";
import { copy } from "@/content/copy";
import type { Wallet } from "@/lib/stellar/wallets";
import { Problem, Working } from "./feedback";
import { ReloadButton } from "./reload-button";

const words = copy.guest.budget;

/** The wallets this browser can use. */
export function WalletList({
  title,
  wallets,
  broken,
  connecting,
  onPick,
}: {
  title: string;
  wallets: Wallet[];
  /** True when the wallet code couldn't be fetched. */
  broken: boolean;
  connecting: boolean;
  onPick: (wallet: Wallet) => void;
}) {
  const [opening, setOpening] = useState("");
  if (broken) {
    return (
      <>
        <Problem text={words.walletsBroken} />
        <div className="mt-4">
          <ReloadButton />
        </div>
      </>
    );
  }
  if (connecting) return <Working text={words.connecting(opening)} />;
  return (
    <div className="mt-4">
      <h2 className="headline text-2xl">{title}</h2>
      {wallets.length === 0 ? <Working text={copy.site.loading} /> : null}
      <ul className="mt-2 border-b border-ink/30">
        {wallets.map((wallet) => (
          <li key={wallet.id}>
            <button
              type="button"
              onClick={() => {
                setOpening(wallet.name);
                onPick(wallet);
              }}
              className="group flex min-h-16 w-full items-center justify-between gap-4 border-t border-ink/30 py-2 text-left hover:border-ink"
            >
              <span>
                <b className="block text-xl font-[720] tracking-[-0.02em]">
                  {words.walletNames[wallet.id]}
                </b>
                <span className="text-ink-soft">{words.wallets[wallet.id]}</span>
              </span>
              <ChevronRight
                aria-hidden="true"
                className="shrink-0 transition-transform group-hover:translate-x-1"
              />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
