"use client";

import { dollars, formatDollars } from "@largesse/core/money";
import { type ReactNode, useEffect, useState } from "react";
import { copy } from "@/content/copy";
import { denominations } from "@/lib/notes";
import type { Guest, Party, PartyRoom } from "@/lib/party/types";
import { usePadStatus } from "@/lib/party/use-pad-status";
import { useFlicks, useRoom } from "@/lib/party/use-party";
import { useSoleTab } from "@/lib/use-sole-tab";
import { Wordmark, WovenTrim } from "../brand";
import { Button, ButtonLink } from "../button";
import { Field } from "../field";
import { ReloadButton } from "../reload-button";
import { SprayPad } from "../spray-pad";

const words = copy.guest;
const BUDGETS = [10, 25, 50, 100] as const;
const LARGEST_BUDGET = 1000;

interface Me {
  name: string;
  place: string | null;
}

const guestKey = (code: string) => `largesse.guest.${code}`;

export function GuestApp({ code }: { code: string }) {
  const { room, state } = useRoom(code);
  const [guestId, setGuestId] = useState<string | null>(null);
  const [me, setMe] = useState<Me | null>(null);

  useEffect(() => setGuestId(localStorage.getItem(guestKey(code))), [code]);

  if (state.kind === "loading") return <Sheet title={copy.site.loading} />;
  if (state.kind === "unreachable") {
    return (
      <Sheet title={copy.site.unreachable}>
        <ReloadButton />
      </Sheet>
    );
  }
  if (state.kind === "missing" || !room) {
    return (
      <Sheet title={words.notFound}>
        <ButtonLink href="/">{copy.site.goHome}</ButtonLink>
      </Sheet>
    );
  }

  const { party, connected } = state;
  const guest = party.guests.find((one) => one.id === guestId) ?? null;
  if (party.status === "settling" || party.status === "settled") {
    return <Ended party={party} guest={guest} />;
  }
  if (guest) return <Spraying room={room} party={party} guest={guest} connected={connected} />;
  if (!me) return <JoinStep party={party} onDone={setMe} />;
  return (
    <BudgetStep
      room={room}
      party={party}
      me={me}
      onOpen={(id) => {
        localStorage.setItem(guestKey(code), id);
        setGuestId(id);
      }}
    />
  );
}

/** One card, one action. The frame every step of the guest's page sits in. */
function Sheet({ title, party, children }: { title: string; party?: Party; children?: ReactNode }) {
  return (
    <div className="flex min-h-[calc(100svh-1.75rem)] flex-col">
      <WovenTrim className="h-2" />
      <header className="bg-night text-ivory">
        <div className="mx-auto w-full max-w-md px-5 py-4">
          <Wordmark className="text-xl" />
          {party ? (
            <p className="mt-3 text-mist">
              {words.joining}
              <span className="block font-display text-2xl leading-snug text-ivory [overflow-wrap:anywhere]">
                {party.name}
              </span>
            </p>
          ) : null}
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-5 py-7">
        <h1 className="font-display text-3xl leading-tight">{title}</h1>
        {children}
      </main>
    </div>
  );
}

function JoinStep({ party, onDone }: { party: Party; onDone: (me: Me) => void }) {
  const [name, setName] = useState("");
  const [place, setPlace] = useState("");
  const [wrong, setWrong] = useState(false);
  return (
    <Sheet title={words.whoSprays} party={party}>
      <form
        noValidate
        className="flex flex-1 flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim() === "") setWrong(true);
          else onDone({ name: name.trim(), place: place.trim() || null });
        }}
      >
        <Field
          label={words.yourName}
          hint={words.yourNameHint}
          value={name}
          maxLength={24}
          autoComplete="given-name"
          onChange={(event) => {
            setName(event.target.value);
            setWrong(false);
          }}
          error={wrong ? words.nameMissing : null}
        />
        <Field
          label={words.yourPlace}
          value={place}
          maxLength={24}
          autoComplete="address-level2"
          onChange={(event) => setPlace(event.target.value)}
        />
        <Button type="submit" className="mt-auto w-full">
          {words.continue}
        </Button>
      </form>
    </Sheet>
  );
}

function BudgetStep({
  room,
  party,
  me,
  onOpen,
}: {
  room: PartyRoom;
  party: Party;
  me: Me;
  onOpen: (guestId: string) => void;
}) {
  const [choice, setChoice] = useState<number | "other">(25);
  const [typed, setTyped] = useState("");
  const [wrong, setWrong] = useState(false);
  const [stage, setStage] = useState<"choosing" | "opening" | "failed">("choosing");

  const whole = choice === "other" ? Number(/^\d{1,4}$/.test(typed) ? typed : 0) : choice;

  const open = async () => {
    if (whole < 1 || whole > LARGEST_BUDGET) {
      setWrong(true);
      return;
    }
    setStage("opening");
    try {
      onOpen(await room.join({ ...me, budget: dollars(BigInt(whole)) }));
    } catch (error) {
      console.error("The budget didn't open", error);
      setStage("failed");
    }
  };

  if (stage === "opening") {
    return (
      <Sheet title={words.opening} party={party}>
        <p role="status" className="font-display text-6xl">
          ${whole}
        </p>
        <div aria-hidden="true" className="h-2 overflow-hidden rounded-[2px] bg-rule">
          <div className="h-full w-full origin-left animate-[fill_1.6s_ease-out] bg-fern" />
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet title={words.budgetTitle} party={party}>
      <p className="-mt-3 text-lg">{words.budgetLine}</p>
      <fieldset className="grid grid-cols-2 gap-2.5">
        <legend className="sr-only">{words.budgetTitle}</legend>
        {[...BUDGETS, "other" as const].map((value) => (
          <label
            key={value}
            className={`flex min-h-16 cursor-pointer items-center justify-center rounded-note border-2 border-ink/40 bg-sheet font-display text-2xl hover:border-ink has-checked:border-forest has-checked:bg-forest has-checked:text-ivory has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-gold ${value === "other" ? "col-span-2" : ""}`}
          >
            <input
              type="radio"
              name="budget"
              checked={choice === value}
              onChange={() => {
                setChoice(value);
                setWrong(false);
              }}
              className="sr-only"
            />
            {value === "other" ? words.other : `$${value}`}
          </label>
        ))}
      </fieldset>
      {choice === "other" ? (
        <Field
          label={words.otherAmount}
          inputMode="numeric"
          value={typed}
          maxLength={4}
          onChange={(event) => {
            setTyped(event.target.value.replace(/\D/g, ""));
            setWrong(false);
          }}
          error={wrong ? words.amountInvalid : null}
        />
      ) : null}
      <div className="mt-auto space-y-3">
        {stage === "failed" ? (
          <p role="alert" className="font-semibold text-coral-deep">
            {words.fundingFailed}
          </p>
        ) : null}
        <Button className="w-full" onClick={open}>
          {stage === "failed" ? words.retry : party.isDemo ? words.fundDemo : words.fundWallet}
        </Button>
        <p className="text-center text-sm text-quiet">{words.testDollars}</p>
      </div>
    </Sheet>
  );
}

function Spraying({
  room,
  party,
  guest,
  connected,
}: {
  room: PartyRoom;
  party: Party;
  guest: Guest;
  connected: boolean;
}) {
  const flicks = useFlicks(room, guest.id);
  const status = usePadStatus(flicks, connected);
  const { duplicate, takeOver } = useSoleTab(guest.id);

  if (duplicate) {
    return (
      <Sheet title={words.duplicateTab} party={party}>
        <Button onClick={takeOver}>{words.useThisTab}</Button>
      </Sheet>
    );
  }

  const blocked =
    party.status === "paused"
      ? words.paused
      : guest.sprayed >= guest.deposit && flicks.pending === 0n
        ? words.usedUp
        : null;

  return (
    <main className="flex h-[calc(100svh-1.75rem)] min-h-[26rem] flex-col bg-leaf">
      <WovenTrim className="h-2" />
      <h1 className="mx-auto w-full max-w-lg truncate px-4 pt-3 font-display text-xl text-ivory">
        {party.name}
      </h1>
      <div className="mx-auto min-h-0 w-full max-w-lg flex-1">
        <SprayPad
          name={guest.place ? `${guest.name}, ${guest.place}` : guest.name}
          deposit={guest.deposit}
          sprayed={guest.sprayed}
          pending={flicks.pending}
          status={status}
          denominations={denominations}
          blocked={blocked}
          onFlick={flicks.flick}
        />
      </div>
    </main>
  );
}

function Ended({ party, guest }: { party: Party; guest: Guest | null }) {
  const settled = party.status === "settled";
  const title = !guest ? copy.console.settled : settled ? words.ended : words.returning;
  return (
    <Sheet title={!guest && !settled ? words.closing : title}>
      {guest ? (
        <dl className="border-b-2 border-ink">
          <div className="flex items-baseline justify-between border-t-2 border-ink py-4">
            <dt className="text-lg">{words.yours}</dt>
            <dd className="font-display text-3xl">{formatDollars(guest.sprayed)}</dd>
          </div>
          {guest.returned === null ? null : (
            <div className="flex items-baseline justify-between border-t border-rule py-4">
              <dt className="text-lg">{words.cameBack}</dt>
              <dd className="font-display text-3xl">{formatDollars(guest.returned)}</dd>
            </div>
          )}
        </dl>
      ) : null}
      {settled ? (
        <ButtonLink href={`/r/${party.code}`} className="w-full">
          {words.openRegister}
        </ButtonLink>
      ) : null}
    </Sheet>
  );
}
