"use client";

import type { ReactNode } from "react";
import { copy } from "@/content/copy";
import { useSprayer } from "@/lib/party/hooks";
import type { Room } from "@/lib/party/room";
import type { Slip } from "@/lib/party/slips";
import type { Party } from "@/lib/party/types";
import { useSoleTab } from "@/lib/use-sole-tab";
import { Button } from "../button";
import { SprayPanel } from "../spray-panel";

const words = copy.guest.spray;

/** Sprays from one real budget. Two tabs would sign over each other, so only one may do it. */
export function BudgetPanel({
  room,
  party,
  connected,
  slip,
  page = false,
  header,
  footer,
}: {
  room: Room | null;
  party: Party;
  connected: boolean;
  slip: Slip;
  page?: boolean;
  header?: ReactNode;
  footer?: ReactNode;
}) {
  const { duplicate, takeOver } = useSoleTab(slip.channel);
  const { accepted, pending, status, flick } = useSprayer(room, duplicate ? null : slip);
  const deposit = BigInt(slip.deposit);

  if (duplicate) {
    return (
      <div className="ground-olive grid h-full place-content-center gap-6 p-6">
        <h2 className="headline text-4xl">{copy.guest.otherTab}</h2>
        <Button tone="cream" onClick={takeOver}>
          {copy.guest.useThisTab}
        </Button>
      </div>
    );
  }

  let blocked: string | null = null;
  if (party.status === "paused") blocked = words.paused;
  else if (!flick) blocked = words.steadying;
  else if (accepted >= deposit) blocked = words.usedUp;

  return (
    <SprayPanel
      deposit={deposit}
      accepted={accepted}
      pending={pending}
      status={connected ? status : pending > 0n ? "waiting" : "offline"}
      blocked={blocked}
      page={page}
      header={header}
      footer={footer}
      onFlick={(note) => flick?.(note)}
    />
  );
}
