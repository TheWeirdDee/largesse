"use client";

import { type ReactNode, useMemo } from "react";
import { copy } from "@/content/copy";
import { looseEnds } from "@/lib/party/books";
import { useShower } from "@/lib/party/hooks";
import type { Room } from "@/lib/party/room";
import { isLive, type Party } from "@/lib/party/types";
import { ranked, settledCount, sprayView, topGuests, totalSprayed } from "@/lib/party/views";
import { useOrigin } from "@/lib/use-origin";
import { HallStage } from "../hall-stage";
import { JoinSlip } from "../join-slip";
import { Finale } from "./finale";

const words = copy.hall;
/** How many notes a guest sees below the last one. */
const EARLIER = 3;

/** What the hall should know besides the notes, or null while all is well. */
function noticeFor(party: Party, connected: boolean): string | null {
  if (!connected) return words.reconnecting;
  if (party.status === "paused") return words.paused;
  const done = settledCount(party);
  if (party.status === "partial") {
    const { unsettled, held, unseen } = looseEnds(party);
    if (unsettled > 0) return words.partialText(done, party.guests.length);
    if (held > 0n) return words.heldText(party.celebrantName);
    if (unseen > 0n) return words.unseenText(party.celebrantName);
    return words.refundText(party.celebrantName);
  }
  if (party.status !== "settling") return null;
  return done > 0 ? words.partialText(done, party.guests.length) : words.finalizing;
}

/** The hall of a real party. It only ever shows what the party server has accepted. */
export function LiveHall({
  room,
  party,
  connected,
  invite = false,
  me,
  onNote,
}: {
  room: Room | null;
  party: Party;
  connected: boolean;
  /** Shows the code and the QR while people can still join. */
  invite?: boolean;
  /** The guest who is looking. Their own notes say so, and they see a few of the last ones. */
  me?: string | undefined;
  onNote?: () => void;
}) {
  const origin = useOrigin();
  const shower = useShower(room, onNote);
  const top = useMemo(() => topGuests(party), [party]);
  const [last, ...earlier] = useMemo(
    () =>
      party.recent
        .slice(0, me === undefined ? 1 : EARLIER + 1)
        .map((spray) => ({ ...sprayView(party, spray), mine: spray.guest === me })),
    [party, me],
  );
  const { settlement } = party;
  const settled = party.status === "settled";

  const invitation: ReactNode =
    invite && isLive(party) && origin ? (
      <JoinSlip code={party.code} url={`${origin}/p/${party.code}`} />
    ) : null;

  return (
    <HallStage
      partyName={party.name}
      celebrant={party.celebrantName}
      total={settled ? (settlement?.received ?? 0n) : totalSprayed(party)}
      totalLabel={settled ? words.confirmed : words.liveTotal}
      top={top}
      last={last ?? null}
      earlier={earlier}
      source={shower}
      notice={noticeFor(party, connected)}
      invitation={invitation}
      finale={
        settled ? (
          <Finale
            celebrant={party.celebrantName}
            guests={ranked(party.guests).length}
            transactions={settlement?.hashes.length ?? 0}
          />
        ) : null
      }
    />
  );
}
