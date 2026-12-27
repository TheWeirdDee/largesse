"use client";

import { ArrowUpRight, Check } from "lucide-react";
import { useEffect, useState } from "react";
import { copy } from "@/content/copy";
import { isAccountAddress, isContractAddress } from "@/lib/address";
import { explorerAccount, explorerTransaction, shorten } from "@/lib/network";
import { useAccountCheck } from "@/lib/party/use-account-check";
import { Button } from "../button";
import { CopyButton } from "../copy-button";
import { Problem, Working } from "../feedback";
import styles from "../recover/recover.module.css";
import { TestnetMark } from "../testnet-mark";
import { Receiver } from "./receiver";

const words = copy.receive;

/** What the link asked for. The part after the # never reaches a server. */
type Asked = { kind: "loading" | "open" | "broken" } | { kind: "account"; address: string };

/**
 * Where a celebrant gets a wallet ready to be paid. The link says which account the host has in
 * mind and nothing else. It holds no key, and it can't change where a party's money goes.
 */
export function ReceiveDesk() {
  const [asked, setAsked] = useState<Asked>({ kind: "loading" });
  const [done, setDone] = useState<{ address: string; hash: string | null } | null>(null);
  const expected = asked.kind === "account" ? asked.address : null;
  const { check, again } = useAccountCheck(done ? null : expected);

  useEffect(() => {
    const read = () => {
      const address = decodeURIComponent(window.location.hash.slice(1)).trim();
      setDone(null);
      if (address === "") setAsked({ kind: "open" });
      else if (isAccountAddress(address) || isContractAddress(address)) {
        setAsked({ kind: "account", address });
      } else setAsked({ kind: "broken" });
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  const ready = done ?? (check === "ready" && expected ? { address: expected, hash: null } : null);
  const blocked = check === "issuer" || check === "unauthorized" ? check : null;

  return (
    <div className={styles.layout}>
      <div className={`${styles.intro} ground-olive`}>
        <h1 className="display text-[clamp(3.2rem,12vw,7rem)]">{words.title}</h1>
        <p className="mt-6 max-w-lg text-xl">{words.intro}</p>
        <TestnetMark className="mt-6" />
        <ul className="mt-10 max-w-lg border-b border-paper/35">
          {words.points.map((point) => (
            <li key={point} className="border-t border-paper/35 py-3 text-lg">
              {point}
            </li>
          ))}
        </ul>
      </div>
      <div className={styles.sheet}>
        {expected ? (
          <div className="mb-6 border-y border-ink/35 py-4">
            <p className="font-[620]">{words.askedFor}</p>
            <p className="typed mt-1 break-all">{expected}</p>
          </div>
        ) : null}
        {ready ? (
          <Ready {...ready} expected={expected} />
        ) : asked.kind === "broken" ? (
          <Problem text={words.broken} />
        ) : asked.kind === "loading" || check === "checking" ? (
          <Working text={copy.account.stages.checking("")} />
        ) : blocked ? (
          <Problem text={copy.createParty.celebrant.checks[blocked]} />
        ) : check === "checkFailed" ? (
          <>
            <Problem text={copy.createParty.celebrant.checks.checkFailed} />
            <Button className="mt-4" onClick={again}>
              {copy.site.tryAgain}
            </Button>
          </>
        ) : (
          <Receiver expected={expected} onReady={(address, hash) => setDone({ address, hash })} />
        )}
      </div>
    </div>
  );
}

function Ready({
  address,
  hash,
  expected,
}: {
  address: string;
  hash: string | null;
  expected: string | null;
}) {
  const link = "link inline-flex min-h-11 items-center gap-1.5";
  return (
    <section>
      <div role="status">
        <h2 className="headline flex gap-3 text-3xl text-good">
          <Check aria-hidden="true" strokeWidth={3} className="mt-1 size-7 shrink-0" />
          {words.ready}
        </h2>
      </div>
      <p className="mt-4 text-lg">
        {address === expected ? words.hostKnows : words.tellHost(shorten(address, 5))}
      </p>
      {isContractAddress(address) ? <p className="mt-4">{words.passkeyAccount}</p> : null}
      {address === expected ? null : (
        <>
          <p className="typed mt-4 break-all">{address}</p>
          <CopyButton
            tone="ink"
            className="mt-4 w-full"
            label={words.copyAddress}
            text={() => address}
          />
        </>
      )}
      <p className="mt-6 flex flex-wrap gap-x-6">
        {hash ? (
          <a href={explorerTransaction(hash)} target="_blank" rel="noreferrer" className={link}>
            {copy.site.transaction}
            <ArrowUpRight aria-hidden="true" className="size-4" />
            <span className="sr-only">{copy.site.opensNew}</span>
          </a>
        ) : null}
        <a href={explorerAccount(address)} target="_blank" rel="noreferrer" className={link}>
          {copy.site.account}
          <ArrowUpRight aria-hidden="true" className="size-4" />
          <span className="sr-only">{copy.site.opensNew}</span>
        </a>
      </p>
    </section>
  );
}
