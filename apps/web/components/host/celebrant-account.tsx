"use client";

import { Check } from "lucide-react";
import { useState } from "react";
import { copy } from "@/content/copy";
import type { AccountCheck } from "@/lib/party/use-account-check";
import { Button } from "../button";
import { CopyButton } from "../copy-button";
import { Problem, Working } from "../feedback";
import { Receiver } from "../receive/receiver";

const words = copy.createParty.celebrant;

const setupLink = (address: string | null) =>
  `${window.location.origin}/app/receive${address ? `#${address}` : ""}`;

/** What the ledger says about the celebrant's account, and what can be done about it from here. */
export function CelebrantAccount({
  address,
  check,
  onCheckAgain,
  onReady,
}: {
  /** Null until a whole address is there. */
  address: string | null;
  check: AccountCheck | null;
  onCheckAgain: () => void;
  onReady: (address: string) => void;
}) {
  const [here, setHere] = useState(false);
  if (check === "checking") return <Working text={words.checking} />;
  if (check === "ready") {
    return (
      <p role="status" className="mt-3 flex items-center gap-2 font-[620] text-good">
        <Check aria-hidden="true" strokeWidth={3} className="size-5 shrink-0" />
        {words.checks.ready}
      </p>
    );
  }
  if (check === "checkFailed") {
    return (
      <>
        <Problem text={words.checks.checkFailed} />
        <Button tone="line" className="mt-4" onClick={onCheckAgain}>
          {copy.site.tryAgain}
        </Button>
      </>
    );
  }
  // Nothing can be done for these two, so the only way on is with another account.
  const useless = check === "issuer" || check === "unauthorized";
  const account = useless ? null : address;
  return (
    <div className="mt-5">
      {useless ? (
        <Problem text={words.checks[check]} />
      ) : (
        <p role={check ? "status" : undefined} className="font-[620]">
          {check ? words.checks[check] : words.noAddress}
        </p>
      )}
      <CopyButton
        tone={account ? "ink" : "line"}
        className="mt-4 w-full"
        label={account ? words.copyLink : words.copyBlankLink}
        done={words.linkCopied}
        text={() => setupLink(account)}
      />
      <p className="small-print mt-2 text-ink-soft">
        {account ? words.watching : words.blankLinkHint}
      </p>
      {here ? (
        <Receiver
          key={account}
          expected={account}
          onReady={(ready) => {
            setHere(false);
            onReady(ready);
          }}
        />
      ) : (
        <Button tone="line" className="mt-4 w-full" onClick={() => setHere(true)}>
          {words.setUpHere}
        </Button>
      )}
    </div>
  );
}
