"use client";

import type { ReactNode } from "react";
import { copy } from "@/content/copy";
import { useSprayer } from "@/lib/party/hooks";
import type { Room } from "@/lib/party/room";
import { type Slip, slips } from "@/lib/party/slips";
import type { Party } from "@/lib/party/types";
import { useSoleTab } from "@/lib/use-sole-tab";
import { Button } from "../button";
import { ReloadButton } from "../reload-button";
import { type Blocked, SprayPanel } from "../spray-panel";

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
  const { accepted, pending, status, flick, broken } = useSprayer(room, duplicate ? null : slip);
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

  if (broken) {
    return (
      <div role="alert" className="ground-olive grid h-full place-content-center gap-6 p-6">
        <h2 className="headline text-4xl">{copy.guest.spray.broken}</h2>
        <ReloadButton tone="cream" />
      </div>
    );
  }

  let blocked: Blocked | null = null;
  if (status === "disputed") blocked = "disputed";
  else if (party.status === "paused") blocked = "paused";
  else if (!flick) blocked = "steadying";
  else if (accepted >= deposit) blocked = "usedUp";

  return (
    <SprayPanel
      deposit={deposit}
      accepted={accepted}
      pending={pending}
      status={connected ? status : pending > 0n ? "waiting" : "offline"}
      blocked={blocked}
      unsaved={slips.isUnsaved(slip)}
      page={page}
      header={header}
      footer={footer}
      onFlick={(note) => flick?.(note)}
    />
  );
}
