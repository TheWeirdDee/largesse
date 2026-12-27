"use client";

import { dollars, formatDollars } from "@largesse/core/money";
import { Check, ChevronRight, LoaderCircle, TriangleAlert } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { copy } from "@/content/copy";
import { shorten } from "@/lib/network";
import type { Denomination } from "@/lib/notes";
import {
  type ConnectedWallet,
  type Funding,
  type FundingProblem,
  type FundingStep,
  type Person,
  useFunding,
} from "@/lib/party/funding";
import type { Slip } from "@/lib/party/slips";
import type { Party } from "@/lib/party/types";
import { Button, ButtonLink } from "../button";
import { CopyButton } from "../copy-button";
import { Note } from "../note";
import { ReloadButton } from "../reload-button";
import { TestnetMark } from "../testnet-mark";
import styles from "./guest.module.css";
import { StepSheet } from "./step";

const words = copy.guest.budget;
const AMOUNTS = [20, 50, 100];
const LARGEST = 1000;
/** What a demo budget holds. The relay decides, and this only words the button. */
const DEMO_AMOUNT = "$200";

/** The fewest notes that make up an amount, for the little fan above the buttons. */
function handOf(amount: number): Denomination[] {
  const hand: Denomination[] = [];
  let left = amount;
  for (const note of [100, 20, 5, 1] as const) {
    while (left >= note && hand.length < 5) {
      hand.push(note);
      left -= note;
    }
  }
  return hand;
}

function sentence(problem: FundingProblem, wait: number | null): string {
  const text = words[problem];
  return typeof text === "function" ? text(wait) : text;
}

export function BudgetStep({
  party,
  person,
  onBack,
  onReady,
}: {
  party: Party;
  person: Person;
  onBack: () => void;
  onReady: (slip: Slip) => void;
}) {
  const funding = useFunding(party, person, onReady);
  /** Kept here, so a declined wallet comes back to the amount the guest chose. */
  const [choice, setChoice] = useState<Choice>({ picked: 50, typed: "" });
  const { busy, problem, wait, unfinished } = funding;
  const stage = busy === "sign" || busy === "confirm" || busy === "verify" ? busy : null;

  return (
    <StepSheet title={words.title} onBack={busy || unfinished ? undefined : onBack}>
      {stage ? (
        <Progress stage={stage} demo={party.demo} funding={funding} />
      ) : unfinished ? (
        <Unfinished slip={unfinished} funding={funding} />
      ) : (
        <>
          <TestnetMark className="mt-4" />
          <p className="mt-4 text-lg">{words.explain}</p>
          {party.demo ? (
            <DemoBudget funding={funding} />
          ) : funding.forgetful || problem === "forgetful" ? (
            <Forgetful code={party.code} />
          ) : (
            <OwnBudget funding={funding} choice={choice} onChoose={setChoice} />
          )}
        </>
      )}
      {problem && problem !== "forgetful" && !stage ? (
        <Problem key={problem} text={sentence(problem, wait)} sudden />
      ) : null}
    </StepSheet>
  );
}

function DemoBudget({ funding }: { funding: Funding }) {
  return (
    <div className="mt-8">
      <Hand amount={200} />
      <Button className="mt-8 w-full" onClick={funding.fundDemo}>
        {words.demo(DEMO_AMOUNT)}
      </Button>
      <p className="mt-4 text-ink-soft">{words.demoHint}</p>
    </div>
  );
}

/** In a browser that can't keep the slip, the only thing to offer is the way to another one. */
function Forgetful({ code }: { code: string }) {
  return (
    <>
      <Problem text={words.forgetful} />
      <CopyButton
        tone="ink"
        className="mt-6 w-full"
        label={copy.console.copyLink}
        text={() => `${window.location.origin}/p/${code}`}
      />
    </>
  );
}

interface Choice {
  /** Null while the guest types an amount of their own. */
  picked: number | null;
  typed: string;
}

function OwnBudget({
  funding,
  choice: { picked, typed },
  onChoose,
}: {
  funding: Funding;
  choice: Choice;
  onChoose: (choice: Choice) => void;
}) {
  const [asked, setAsked] = useState(false);
  const amount = picked ?? (/^\d{1,4}$/.test(typed) ? Number(typed) : 0);
  const valid = amount >= 1 && amount <= LARGEST;
  const id = useId();
  const { connected, busy } = funding;
  const short =
    connected !== null &&
    (connected.dollars === null || connected.dollars < dollars(BigInt(amount || 0)));

  return (
    <>
      <fieldset className="mt-7">
        <legend className="sr-only">{words.title}</legend>
        <div className={styles.amounts}>
          {[...AMOUNTS, null].map((value) => (
            <label key={value}>
              <input
                type="radio"
                name={id}
                className="sr-only"
                checked={picked === value}
                onChange={() => onChoose({ picked: value, typed })}
              />
              {value === null ? words.other : `$${value}`}
            </label>
          ))}
        </div>
        {picked === null ? (
          <div className="mt-5">
            <label htmlFor={`${id}-other`} className="font-[650]">
              {words.otherAmount}
            </label>
            <div className="flex items-baseline border-b-2 border-ink text-4xl font-[760] focus-within:border-brick">
              $
              <input
                id={`${id}-other`}
                inputMode="numeric"
                autoComplete="off"
                value={typed}
                maxLength={4}
                aria-invalid={asked && !valid}
                onChange={(event) =>
                  onChoose({ picked, typed: event.target.value.replace(/\D/g, "") })
                }
                className="min-h-14 w-full bg-transparent pl-1 focus-visible:shadow-none focus-visible:outline-none"
              />
            </div>
            {asked && !valid ? (
              <p role="alert" className="mt-2 font-[620] text-bad">
                {words.invalid}
              </p>
            ) : null}
          </div>
        ) : null}
      </fieldset>
      <Hand amount={valid ? amount : 0} />
      {connected ? (
        <>
          <Account connected={connected} onChange={funding.disconnect} />
          {short ? (
            <SetUp connected={connected} funding={funding} />
          ) : (
            <Button
              className="mt-5 w-full"
              disabled={busy !== null}
              onClick={() => {
                setAsked(true);
                if (valid) funding.fund(BigInt(amount));
              }}
            >
              {busy === "preparing" ? <Spinner /> : null}
              {busy === "preparing" ? words.preparing : words.fund(`$${amount || 0}`)}
            </Button>
          )}
        </>
      ) : (
        <Wallets funding={funding} />
      )}
      <FirstTime />
    </>
  );
}

/** For guests who have never paid from a Stellar wallet. */
const FirstTime = () => (
  <details className={styles.help}>
    <summary>{words.help.title}</summary>
    <ul>
      {words.help.points.map((point) => (
        <li key={point}>{point}</li>
      ))}
    </ul>
  </details>
);

function Wallets({ funding: { wallets, broken, busy, connect } }: { funding: Funding }) {
  const [opening, setOpening] = useState("");
  if (broken) {
    return (
      <>
        <Problem text={words.walletsBroken} />
        <div className="mt-4">
          <ReloadButton />
        </div>
      </>
    );
  }
  if (busy === "connecting") return <Working text={words.connecting(opening)} />;
  return (
    <div className="mt-4">
      <h2 className="headline text-2xl">{words.wallet}</h2>
      {wallets.length === 0 ? <Working text={copy.site.loading} /> : null}
      <ul className="mt-2 border-b border-ink/30">
        {wallets.map((wallet) => (
          <li key={wallet.id}>
            <button
              type="button"
              onClick={() => {
                setOpening(wallet.name);
                connect(wallet);
              }}
              className="group flex min-h-16 w-full items-center justify-between gap-4 border-t border-ink/30 py-2 text-left hover:border-ink"
            >
              <span>
                <b className="block text-xl font-[720] tracking-[-0.02em]">{wallet.name}</b>
                <span className="text-ink-soft">{words.wallets[wallet.id]}</span>
              </span>
              <ChevronRight
                aria-hidden="true"
                className="shrink-0 transition-transform group-hover:translate-x-1"
              />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Account({ connected, onChange }: { connected: ConnectedWallet; onChange: () => void }) {
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 border-y border-ink/30 py-2">
      <p>
        <span className="block font-[650]">{words.connected(shorten(connected.address, 5))}</span>
        {connected.dollars === null ? null : (
          <span className="text-ink-soft">{words.balance(formatDollars(connected.dollars))}</span>
        )}
      </p>
      <Button tone="bare" className="-mr-4" onClick={onChange}>
        {words.change}
      </Button>
    </div>
  );
}

/** For wallets that are new to testnet, or don't hold enough of the test dollar. */
function SetUp({ connected, funding }: { connected: ConnectedWallet; funding: Funding }) {
  const reason = !connected.exists
    ? words.noAccount
    : connected.dollars === null
      ? words.noTrustline
      : words.insufficient(formatDollars(connected.dollars));
  if (funding.approve) return <Approve wallet={connected.wallet.name} onOpen={funding.approve} />;
  if (funding.busy === "settingUp") return <Working text={words.settingUp} />;
  return (
    <div className="mt-5">
      <p>{reason}</p>
      <Button className="mt-4 w-full" onClick={funding.setUp}>
        {words.setUp}
      </Button>
    </div>
  );
}

const STAGES = ["sign", "confirm", "verify"] as const satisfies FundingStep[];

function Progress({
  stage,
  demo,
  funding,
}: {
  stage: (typeof STAGES)[number];
  demo: boolean;
  funding: Funding;
}) {
  const stages = demo ? STAGES.slice(1) : STAGES;
  const at = stages.indexOf(stage);
  return (
    <>
      <ol className="mt-8">
        {stages.map((one, i) => (
          <li
            key={one}
            aria-current={i === at ? "step" : undefined}
            className={`flex min-h-16 items-center gap-4 border-t border-ink/30 text-xl font-[650] tracking-[-0.02em] ${i > at ? "text-ink-soft/80" : ""}`}
          >
            <span className="grid size-7 place-items-center">
              {i < at ? (
                <Check aria-hidden="true" strokeWidth={3} />
              ) : i === at ? (
                <Spinner />
              ) : null}
            </span>
            <span role={i === at ? "status" : undefined}>{words.steps[one]}</span>
          </li>
        ))}
      </ol>
      {funding.approve && funding.connected ? (
        <Approve wallet={funding.connected.wallet.name} onOpen={funding.approve} />
      ) : null}
    </>
  );
}

function Unfinished({ slip, funding }: { slip: Slip; funding: Funding }) {
  const tooLate = funding.problem === "tooLate";
  return (
    <div className="mt-6">
      <p className="text-lg">{words.existing(formatDollars(BigInt(slip.deposit)))}</p>
      {tooLate ? (
        <ButtonLink href={`/recover?budget=${slip.channel}`} className="mt-6 w-full">
          {words.takeBack}
        </ButtonLink>
      ) : (
        <Button className="mt-6 w-full" onClick={funding.finish}>
          {funding.problem ? words.checkAgain : words.resume}
        </Button>
      )}
    </div>
  );
}

function Hand({ amount }: { amount: number }) {
  return (
    <div aria-hidden="true" className={styles.hand}>
      {handOf(amount).map((note, i, all) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: the same note can appear twice
          key={`${amount}-${i}`}
          style={{ "--at": i - (all.length - 1) / 2 } as React.CSSProperties}
        >
          <Note denomination={note} />
        </span>
      ))}
    </div>
  );
}

function Approve({ wallet, onOpen }: { wallet: string; onOpen: () => void }) {
  return (
    <Button className="mt-6 w-full" onClick={onOpen}>
      {words.open(wallet)}
    </Button>
  );
}

const Spinner = () => <LoaderCircle aria-hidden="true" className="size-6 animate-spin" />;

function Working({ text }: { text: string }) {
  return (
    <p role="status" className="mt-6 flex min-h-13 items-center gap-3 text-lg font-[650]">
      <Spinner />
      {text}
    </p>
  );
}

/** What went wrong. A sudden one is brought into view, because it can land below a small screen. */
function Problem({ text, sudden = false }: { text: string; sudden?: boolean }) {
  const line = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (sudden) line.current?.scrollIntoView({ block: "center" });
  }, [sudden]);
  return (
    <p ref={line} role="alert" className="mt-6 flex gap-3 text-lg font-[620] text-bad">
      <TriangleAlert aria-hidden="true" className="mt-0.5 size-6 shrink-0" />
      {text}
    </p>
  );
}
