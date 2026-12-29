import { formatDollars } from "@largesse/core/money";
import { Check, CloudOff, Hourglass, LoaderCircle } from "lucide-react";
import { copy } from "@/content/copy";
import { explorerTransaction } from "@/lib/network";
import { payoutWaits } from "@/lib/party/books";
import { type Slip, slips } from "@/lib/party/slips";
import { undelivered } from "@/lib/party/sprayer";
import type { Guest, Party } from "@/lib/party/types";
import { ButtonLink } from "../button";
import { TestnetMark } from "../testnet-mark";
import styles from "./guest.module.css";
import { ProofButton } from "./proof-button";
import { WalletBalance } from "./wallet-balance";

const words = copy.guest.ended;

/**
 * A guest's own receipt. It says "paid" only once Stellar has, and it isn't finished while any of
 * the deposit is still in the budget.
 */
export function Farewell({ party, guest, slip }: { party: Party; guest: Guest; slip: Slip }) {
  const settled = guest.state === "closed" && guest.paid !== null && guest.returned !== null;
  const waiting = guest.state === "refund_pending";
  const stuck = guest.state === "failed" || waiting;
  /** Out of this budget, and not known to have reached the celebrant. */
  const onItsWay = (settled || waiting) && (guest.paid ?? 0n) > 0n && payoutWaits(party);
  /** Thrown while this phone was cut off, and still here when the party ended. */
  const lost = undelivered((slips.find(slip.code, slip.seat) ?? slip).unsent, guest.sprayed);
  return (
    <div className={`${styles.farewell} ground-deep`}>
      <div aria-hidden="true" className={`${styles.sun} worn`} />
      <h1 className="display relative text-[clamp(2.8rem,13vw,4.4rem)]">
        {settled || waiting ? words.title : copy.guest.spray.finalizing}
      </h1>
      <div className={`${styles.receipt} ground-paper`}>
        <p className="headline text-2xl [overflow-wrap:anywhere]">{party.name}</p>
        <dl className="mt-4">
          <Line name={words.budget} value={formatDollars(guest.deposit)} />
          <Line name={words.sprayed} value={formatDollars(guest.sprayed)} large />
          {settled || waiting ? (
            <>
              <Line
                name={(onItsWay ? words.collected : words.paid)(party.celebrantName)}
                value={formatDollars(guest.paid ?? 0n)}
              />
              <Line name={words.back} value={formatDollars(guest.returned ?? 0n)} />
              <Line name={words.remaining} value={formatDollars(guest.remaining ?? 0n)} />
            </>
          ) : null}
        </dl>
        {settled ? (
          onItsWay ? null : (
            <p role="status" className="mt-4 flex gap-3 text-lg font-[620]">
              <Check aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-good" />
              {words.settled}
            </p>
          )
        ) : (
          <p role="status" className="mt-4 flex gap-3 text-lg font-[620]">
            {stuck ? (
              <Hourglass aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-wait" />
            ) : (
              <LoaderCircle aria-hidden="true" className="mt-0.5 size-6 shrink-0 animate-spin" />
            )}
            {waiting
              ? slip.demo
                ? words.demoRefund
                : words.refund
              : stuck
                ? words.failed
                : words.waiting}
          </p>
        )}
        {onItsWay ? (
          <p role="status" className="mt-4 flex gap-3 text-lg font-[620]">
            <Hourglass aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-wait" />
            {words.payoutWaits(party.celebrantName)}
          </p>
        ) : null}
        {lost > 0n ? (
          <p className="mt-4 flex gap-3 text-lg font-[620]">
            <CloudOff aria-hidden="true" className="mt-0.5 size-6 shrink-0" />
            {words.undelivered(formatDollars(lost))}
          </p>
        ) : null}
        {guest.settlementHash ? (
          <a
            href={explorerTransaction(guest.settlementHash)}
            target="_blank"
            rel="noreferrer"
            className="typed link mt-3 inline-flex min-h-11 items-center"
          >
            {copy.site.transaction}
            <span className="sr-only">{copy.site.opensNew}</span>
          </a>
        ) : null}
        {settled && slip.funder && !slip.demo ? <WalletBalance address={slip.funder} /> : null}
        <TestnetMark className="mt-2" />
        {guest.sprayed > 0n ? (
          <div className="mt-5 border-t border-ink/35 pt-5">
            <ProofButton party={party} slip={slip} tone="line" />
          </div>
        ) : null}
      </div>
      <div className="relative mt-6 flex flex-wrap gap-3">
        <ButtonLink href={`/app/r/${party.code}`} tone="cream">
          {words.register}
        </ButtonLink>
        {stuck && !slip.demo ? (
          <ButtonLink href={`/app/recover?budget=${slip.channel}`} tone="line">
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
