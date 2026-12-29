"use client";

import { formatDollars } from "@largesse/core/money";
import { Wifi, WifiOff } from "lucide-react";
import { copy } from "@/content/copy";
import { explorerContract, shorten } from "@/lib/network";
import type { Room } from "@/lib/party/room";
import { type Slip, slips } from "@/lib/party/slips";
import type { Party } from "@/lib/party/types";
import { ButtonLink } from "../button";
import { CopyButton } from "../copy-button";
import { Drawer } from "../drawer";
import { TestnetMark } from "../testnet-mark";
import { BudgetPanel } from "./budget-panel";
import styles from "./guest.module.css";
import { ProofButton } from "./proof-button";

const words = copy.guest.spray;

export function SprayScreen({
  room,
  party,
  slip,
  connected,
}: {
  room: Room | null;
  party: Party;
  slip: Slip;
  connected: boolean;
}) {
  const Signal = connected ? Wifi : WifiOff;
  return (
    <div className={styles.spray}>
      <h1 className="sr-only">{party.name}</h1>
      <BudgetPanel
        room={room}
        party={party}
        connected={connected}
        slip={slip}
        page
        header={
          <>
            <div className={styles.top}>
              <p className="min-w-0 flex-1 truncate font-[700] tracking-[-0.02em]">{party.name}</p>
              <TestnetMark brief />
              <p role="status" className="flex shrink-0 items-center gap-1.5 font-[620]">
                <Signal aria-hidden="true" className="size-5" />
                {connected ? words.live : words.reconnecting}
              </p>
            </div>
            {slips.isUnsaved(slip) ? (
              <p className="small-print font-[620] text-wait-on-olive">
                {slip.demo ? words.unsavedDemo : words.unsaved}
              </p>
            ) : null}
          </>
        }
        footer={<BudgetDrawer party={party} slip={slip} />}
      />
    </div>
  );
}

function BudgetDrawer({ party, slip }: { party: Party; slip: Slip }) {
  const me = party.guests.find(({ channel }) => channel === slip.channel);
  const proof =
    me && me.sprayed > 0n ? <ProofButton party={party} slip={slip} tone="line" /> : null;
  return (
    <Drawer label={words.details}>
      <dl className="space-y-4">
        <div>
          <dt className="font-[650]">{words.yourBudget}</dt>
          <dd className="figures text-5xl">{formatDollars(BigInt(slip.deposit))}</dd>
        </div>
        <div>
          <dt className="font-[650]">{words.contract}</dt>
          <dd>
            <a
              href={explorerContract(slip.channel)}
              target="_blank"
              rel="noreferrer"
              className="typed link inline-flex min-h-11 items-center"
            >
              {shorten(slip.channel, 8)}
              <span className="sr-only">{copy.site.opensNew}</span>
            </a>
          </dd>
        </div>
      </dl>
      <TestnetMark className="mt-5" />
      {slip.demo ? (
        <div className="mt-5 space-y-6">
          <p>{copy.guest.budget.demoHint}</p>
          {proof}
        </div>
      ) : (
        <div className="mt-6 space-y-3">
          <CopyButton
            tone="ink"
            className="w-full"
            label={words.slip}
            text={() => `${window.location.origin}/app/recover?budget=${slip.channel}`}
          />
          <p className="text-ink-soft">{words.slipHint}</p>
          <ButtonLink href={`/app/recover?budget=${slip.channel}`} tone="line" className="w-full">
            {words.recover}
          </ButtonLink>
          {proof}
        </div>
      )}
    </Drawer>
  );
}
