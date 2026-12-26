import { formatDollars } from "@largesse/core/money";
import { LoaderCircle } from "lucide-react";
import { copy } from "@/content/copy";
import { explorerTransaction, shorten } from "@/lib/network";
import type { Slip } from "@/lib/party/slips";
import type { Guest, Party } from "@/lib/party/types";
import { ButtonLink } from "../button";
import styles from "./guest.module.css";

const words = copy.guest.ended;

/** A guest's own receipt. It says "paid" only once Stellar has. */
export function Farewell({ party, guest, slip }: { party: Party; guest: Guest; slip: Slip }) {
  const settled = guest.state === "closed" && guest.paid !== null && guest.returned !== null;
  return (
    <div className={`${styles.farewell} ground-deep`}>
      <div aria-hidden="true" className={`${styles.sun} worn`} />
      <h1 className="display relative text-[clamp(2.8rem,13vw,4.4rem)]">
        {settled ? words.title : copy.guest.spray.finalizing}
      </h1>
      <div className={`${styles.receipt} ground-paper`}>
        <p className="headline text-2xl [overflow-wrap:anywhere]">{party.name}</p>
        <dl className="mt-4">
          <Line name={words.sprayed} value={formatDollars(guest.sprayed)} large />
          {settled ? (
            <>
              <Line
                name={words.paid(party.celebrantName)}
                value={formatDollars(guest.paid ?? 0n)}
              />
              <Line name={words.back} value={formatDollars(guest.returned ?? 0n)} />
            </>
          ) : null}
        </dl>
        {settled ? (
          guest.settlementHash ? (
            <a
              href={explorerTransaction(guest.settlementHash)}
              target="_blank"
              rel="noreferrer"
              className="typed link mt-3 inline-flex min-h-11 items-center"
            >
              {shorten(guest.settlementHash, 8)}
              <span className="sr-only">{copy.site.opensNew}</span>
            </a>
          ) : null
        ) : (
          <p role="status" className="mt-4 flex gap-3 text-lg font-[620]">
            {guest.state === "failed" ? null : (
              <LoaderCircle aria-hidden="true" className="mt-0.5 size-6 shrink-0 animate-spin" />
            )}
            {guest.state === "failed" ? words.failed : words.waiting}
          </p>
        )}
      </div>
      <div className="relative mt-6 flex flex-wrap gap-3">
        <ButtonLink href={`/r/${party.code}`} tone="cream">
          {words.register}
        </ButtonLink>
        {guest.state === "failed" && !slip.demo ? (
          <ButtonLink href={`/recover?budget=${slip.channel}`} tone="line">
            {copy.guest.budget.takeBack}
          </ButtonLink>
        ) : null}
      </div>
    </div>
  );
}

function Line({ name, value, large = false }: { name: string; value: string; large?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-t border-ink/35 py-3">
      <dt className="text-lg">{name}</dt>
      <dd className={`figures ${large ? "text-6xl" : "text-3xl"}`}>{value}</dd>
    </div>
  );
}
