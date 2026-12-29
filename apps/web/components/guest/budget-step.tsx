"use client";

import { dollars, formatDollars } from "@largesse/core/money";
import type { AccountState } from "@largesse/core/wire";
import { Check } from "lucide-react";
import { useId, useState } from "react";
import { copy } from "@/content/copy";
import { isContractAddress } from "@/lib/address";
import { shorten } from "@/lib/network";
import type { Denomination } from "@/lib/notes";
import { canPayFees, type SetupProblem } from "@/lib/party/account";
import {
  type ConnectedWallet,
  FREE_DOLLARS,
  type Funding,
  type FundingProblem,
  type FundingStep,
  isFull,
  type Person,
  useFunding,
} from "@/lib/party/funding";
import type { Slip } from "@/lib/party/slips";
import type { Party } from "@/lib/party/types";
import { Button, ButtonLink } from "../button";
import { CopyButton } from "../copy-button";
import { Problem, SetupProgress, Spinner, setupSentence, Working } from "../feedback";
import { Note } from "../note";
import { TestnetMark } from "../testnet-mark";
import { WalletList } from "../wallet-list";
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

const isSetupProblem = (problem: FundingProblem): problem is SetupProblem =>
  problem in copy.account.problems;

/** What a wallet still lacks before this budget can be funded from it. */
type Need = Exclude<AccountState, "ready"> | "dollars";

function needOf({ address, account }: ConnectedWallet, amount: bigint): Need | null {
  if (account.state !== "ready") return account.state;
  if (!canPayFees(address, account)) return "poor";
  return BigInt(account.dollars ?? 0) < amount ? "dollars" : null;
}

function sentence(problem: FundingProblem, wait: number | null): string {
  if (isSetupProblem(problem)) return setupSentence(problem, wait);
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
  /** The page above says these two in place of the button. */
  const isSaid = problem === "forgetful" || (problem === "full" && isFull(party));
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
          ) : isFull(party) ? (
            <Problem text={words.full} />
          ) : funding.forgetful || problem === "forgetful" ? (
            <Forgetful code={party.code} />
          ) : (
            <OwnBudget funding={funding} choice={choice} onChoose={setChoice} />
          )}
        </>
      )}
      {problem && !isSaid && !stage ? (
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
  const need = connected && needOf(connected, dollars(BigInt(amount || 0)));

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
          <Account connected={connected} onChange={busy ? null : funding.disconnect} />
          {need ? (
            <SetUp need={need} connected={connected} funding={funding} />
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
        <WalletList
          title={words.wallet}
          wallets={funding.wallets}
          broken={funding.broken}
          connecting={busy === "connecting"}
          onPick={funding.connect}
        />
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

function Account({
  connected,
  onChange,
}: {
  connected: ConnectedWallet;
  /** Null while something is going on in this wallet. */
  onChange: (() => void) | null;
}) {
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 border-y border-ink/30 py-2">
      <p>
        <span className="block font-[650]">{words.connected(shorten(connected.address, 5))}</span>
        {connected.account.dollars === null ? null : (
          <span className="text-ink-soft">
            {words.balance(formatDollars(BigInt(connected.account.dollars)))}
          </span>
        )}
      </p>
      {onChange ? (
        <Button tone="bare" className="-mr-4" onClick={onChange}>
          {words.change}
        </Button>
      ) : null}
    </div>
  );
}

/** For wallets that are new to testnet, or don't hold enough of the test dollar. */
function SetUp({
  need,
  connected: { account, wallet, address },
  funding: { busy, approve, problem, setUp },
}: {
  need: Need;
  connected: ConnectedWallet;
  funding: Funding;
}) {
  if (busy === "paying") return <Working text={words.paying} />;
  if (busy === "opening" || busy === "approving" || busy === "adding" || busy === "checking") {
    return <SetupProgress stage={busy} wallet={wallet.name} approve={approve} />;
  }
  if (need === "issuer" || need === "unauthorized") {
    return problem === need ? null : <Problem text={copy.account.problems[need]} />;
  }
  const held = BigInt(account.dollars ?? 0);
  if (need === "dollars" && held >= FREE_DOLLARS) {
    return <p className="mt-5">{words.tooMuch(formatDollars(held))}</p>;
  }
  return (
    <div className="mt-5">
      <p>
        {need === "dollars"
          ? words.insufficient(formatDollars(held))
          : isContractAddress(address)
            ? copy.account.passkeyUnopened
            : copy.account.states[need]}
      </p>
      <Button className="mt-4 w-full" onClick={setUp}>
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
  const passkey = isContractAddress(funding.connected?.address ?? "");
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
            <span role={i === at ? "status" : undefined}>
              {(passkey ? words.passkeySteps : words.steps)[one]}
            </span>
          </li>
        ))}
      </ol>
      {funding.approve && funding.connected ? (
        <Approve
          wallet={funding.connected.wallet.name}
          hint={passkey ? words.passkeyHint : copy.account.stay(funding.connected.wallet.name)}
          onOpen={funding.approve}
        />
      ) : null}
    </>
  );
}

function Unfinished({ slip, funding }: { slip: Slip; funding: Funding }) {
  const tooLate = funding.problem === "tooLate" || funding.problem === "filled";
  return (
    <div className="mt-6">
      <p className="text-lg">{words.existing(formatDollars(BigInt(slip.deposit)))}</p>
      {tooLate ? (
        <ButtonLink href={`/app/recover?budget=${slip.channel}`} className="mt-6 w-full">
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

function Approve({ wallet, hint, onOpen }: { wallet: string; hint: string; onOpen: () => void }) {
  return (
    <>
      <Button className="mt-6 w-full" onClick={onOpen}>
        {words.open(wallet)}
      </Button>
      <p className="mt-3 text-ink-soft">{hint}</p>
    </>
  );
}
