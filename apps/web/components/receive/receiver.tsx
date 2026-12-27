"use client";

import { copy } from "@/content/copy";
import { shorten } from "@/lib/network";
import { useReceiver } from "@/lib/party/use-receiver";
import { Button } from "../button";
import { Problem, SetupProgress, setupSentence } from "../feedback";
import { WalletList } from "../wallet-list";

const words = copy.receive;

/** Connects a wallet and makes it ready to be paid. Its owner approves one thing, the dollar. */
export function Receiver({
  expected,
  onReady,
}: {
  /** The account that has to be prepared, when that is settled already. */
  expected: string | null;
  onReady: (address: string, hash: string | null) => void;
}) {
  const receiver = useReceiver(expected, onReady);
  const { chosen, stranger, account, busy, problem, wait } = receiver;
  const trouble = problem ? (
    <Problem key={problem} text={setupSentence(problem, wait)} sudden />
  ) : null;

  if (stranger && expected) {
    return (
      <div role="alert" className="mt-5">
        <p className="font-[620]">
          {words.stranger(shorten(stranger.address, 5), shorten(expected, 5))}
        </p>
        <Button className="mt-4 w-full" onClick={receiver.forget}>
          {words.another}
        </Button>
        <Button tone="line" className="mt-3 w-full" onClick={receiver.accept}>
          {words.prepareStranger(shorten(stranger.address, 5))}
        </Button>
      </div>
    );
  }
  if (chosen) {
    return (
      <div className="mt-4">
        <div className="flex flex-wrap items-center justify-between gap-x-4 border-y border-ink/30 py-2">
          <p className="font-[650]">{copy.guest.budget.connected(shorten(chosen.address, 5))}</p>
          {busy ? null : (
            <Button tone="bare" className="-mr-4" onClick={receiver.forget}>
              {copy.guest.budget.change}
            </Button>
          )}
        </div>
        {busy && busy !== "connecting" ? (
          <SetupProgress stage={busy} wallet={chosen.wallet.name} approve={receiver.approve} />
        ) : account && account.state !== "ready" ? (
          <>
            {trouble}
            {account.state === "issuer" || account.state === "unauthorized" ? null : (
              <>
                {account.state === "noTrustline" ? (
                  <p className="mt-5">{copy.account.states.noTrustline}</p>
                ) : null}
                <Button className="mt-4 w-full" onClick={receiver.again}>
                  {words.carryOn}
                </Button>
              </>
            )}
          </>
        ) : problem ? (
          <>
            {trouble}
            <Button className="mt-4 w-full" onClick={receiver.again}>
              {copy.site.tryAgain}
            </Button>
          </>
        ) : null}
      </div>
    );
  }
  return (
    <>
      <WalletList
        title={words.choose}
        wallets={receiver.wallets}
        broken={receiver.broken}
        connecting={busy === "connecting"}
        onPick={receiver.connect}
      />
      {trouble}
    </>
  );
}
