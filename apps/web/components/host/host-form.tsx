"use client";

import { LoaderCircle, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { copy } from "@/content/copy";
import { isAccountAddress, isContractAddress } from "@/lib/address";
import { longDate } from "@/lib/dates";
import { NETWORK } from "@/lib/network";
import { newToken, RelayError, relay } from "@/lib/party/relay";
import { hostTokens } from "@/lib/party/slips";
import { useAccountCheck } from "@/lib/party/use-account-check";
import { Button } from "../button";
import { Field } from "../field";
import { HallStage } from "../hall-stage";
import { TestnetMark } from "../testnet-mark";
import { CelebrantAccount } from "./celebrant-account";
import styles from "./host-form.module.css";

const words = copy.createParty;
const STEPS = 3;

interface Draft {
  name: string;
  hostName: string;
  date: string;
  celebrantName: string;
  address: string;
}

const EMPTY: Draft = { name: "", hostName: "", date: "", celebrantName: "", address: "" };

const DRAFT_KEY = "largesse.draft";
/** What was typed, for as long as the tab lives. Without storage the form just starts empty. */
const drafts = {
  save: (draft: Draft) => inStorage(() => sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft))),
  forget: () => inStorage(() => sessionStorage.removeItem(DRAFT_KEY)),
  load: (): Draft | null =>
    inStorage(() => {
      const text = sessionStorage.getItem(DRAFT_KEY);
      return text ? { ...EMPTY, ...JSON.parse(text) } : null;
    }),
};

function inStorage<T>(work: () => T): T | null {
  try {
    return work();
  } catch (error) {
    console.warn("This browser can't keep the form", error);
    return null;
  }
}

/** What stopped the party from being created, as one of this form's sentences. */
function reasonFor(error: unknown): string {
  if (!(error instanceof RelayError)) return words.review.failed;
  if (error.reason === "receive") return words.celebrant.changed;
  const crowded = ["busy", "slow", "full"].includes(error.reason);
  return crowded ? words.review.busy(error.wait) : words.review.failed;
}

/** Three short steps, with the hall screen being set in type beside them as the host writes. */
export function HostForm() {
  const router = useRouter();
  const [draft, setDraft] = useState(EMPTY);
  const [step, setStep] = useState(1);
  const [creating, setCreating] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  /** Kept between attempts, so trying again can't make a second party. */
  const token = useRef<string | null>(null);
  const change = (part: Partial<Draft>) =>
    setDraft((before) => {
      const next = { ...before, ...part };
      drafts.save(next);
      return next;
    });
  // The celebrant's link has to be sent from another app, and phones forget pages meanwhile.
  useEffect(() => {
    const kept = drafts.load();
    if (kept) setDraft(kept);
  }, []);

  const create = async () => {
    setCreating(true);
    setFailed(null);
    token.current ??= newToken();
    try {
      const { code } = await relay.createParty({
        name: draft.name.trim(),
        hostName: draft.hostName.trim(),
        date: draft.date || null,
        celebrantName: draft.celebrantName.trim(),
        celebrantAddress: draft.address.trim(),
        token: token.current,
      });
      drafts.forget();
      const kept = hostTokens.save(code, token.current);
      router.push(kept ? `/app/host/${code}` : `/app/host/${code}#${token.current}`);
    } catch (error) {
      setCreating(false);
      setFailed(reasonFor(error));
    }
  };

  return (
    <div className={styles.layout}>
      <div className={styles.sheet}>
        <h1 className="sr-only">{words.title}</h1>
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <p className="font-[650]">{words.step(step, STEPS)}</p>
          <TestnetMark />
        </div>
        {step === 1 ? (
          <PartyStep draft={draft} onChange={change} onNext={() => setStep(2)} />
        ) : step === 2 ? (
          <CelebrantStep
            draft={draft}
            onChange={change}
            onBack={() => setStep(1)}
            onNext={() => setStep(3)}
          />
        ) : (
          <Review draft={draft} onEdit={setStep} disabled={creating}>
            {failed ? <Trouble>{failed}</Trouble> : null}
            <Button className="mt-7 w-full" disabled={creating} onClick={create}>
              {creating ? <Spinner /> : null}
              {words.review.submit}
            </Button>
            {creating ? (
              <p role="status" className="mt-4 text-lg">
                {words.review.creating}
              </p>
            ) : null}
          </Review>
        )}
      </div>
      <figure className={styles.preview}>
        <HallStage
          partyName={draft.name.trim() || words.party.namePlaceholder}
          celebrant={draft.celebrantName.trim() || words.celebrant.testName}
          total={0n}
          top={[]}
          last={null}
          source={null}
        />
        <figcaption>{words.preview}</figcaption>
      </figure>
    </div>
  );
}

interface StepProps {
  draft: Draft;
  onChange: (part: Partial<Draft>) => void;
  onNext: () => void;
}

function PartyStep({ draft, onChange, onNext }: StepProps) {
  const [asked, setAsked] = useState(false);
  const missing = (value: string) => (asked && value.trim() === "" ? words.required : null);
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setAsked(true);
        if (draft.name.trim() && draft.hostName.trim()) onNext();
      }}
    >
      <Title>{words.party.title}</Title>
      <div className="mt-8 space-y-7">
        <Field
          label={words.party.name}
          hint={words.party.nameHint}
          error={missing(draft.name)}
          value={draft.name}
          maxLength={40}
          placeholder={words.party.namePlaceholder}
          autoComplete="off"
          onChange={(event) => onChange({ name: event.target.value })}
        />
        <Field
          label={words.party.hostName}
          hint={words.party.hostHint}
          error={missing(draft.hostName)}
          value={draft.hostName}
          maxLength={30}
          autoComplete="name"
          onChange={(event) => onChange({ hostName: event.target.value })}
        />
        <Field
          label={words.party.date}
          type="date"
          value={draft.date}
          onChange={(event) => onChange({ date: event.target.value })}
        />
      </div>
      <Button type="submit" className="mt-9 w-full">
        {words.next}
      </Button>
    </form>
  );
}

function CelebrantStep({ draft, onChange, onBack, onNext }: StepProps & { onBack: () => void }) {
  const [asked, setAsked] = useState(false);
  const address = draft.address.trim();
  const wellFormed = isAccountAddress(address) || isContractAddress(address);
  const { check, again } = useAccountCheck(wellFormed ? address : null);
  const nameMissing = draft.celebrantName.trim() === "";

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setAsked(true);
        if (!nameMissing && check === "ready") onNext();
      }}
    >
      <Title>{words.celebrant.title}</Title>
      <div className="mt-8 space-y-7">
        <Field
          label={words.celebrant.name}
          error={asked && nameMissing ? words.required : null}
          value={draft.celebrantName}
          maxLength={30}
          autoComplete="off"
          onChange={(event) => onChange({ celebrantName: event.target.value })}
        />
        <div>
          <Field
            label={words.celebrant.address}
            hint={words.celebrant.addressHint}
            error={
              address === ""
                ? asked
                  ? words.required
                  : null
                : wellFormed || !(asked || address.length >= 56)
                  ? null
                  : words.addressInvalid
            }
            value={draft.address}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            className="typed !text-lg"
            onChange={(event) => onChange({ address: event.target.value.toUpperCase() })}
          />
          <CelebrantAccount
            address={wellFormed ? address : null}
            check={check}
            onCheckAgain={again}
            onReady={(ready) => {
              onChange({ address: ready });
              if (ready === address) again();
            }}
          />
        </div>
        <div className="border-t border-ink/30 pt-3">
          <Button
            tone="bare"
            className="-ml-4"
            onClick={() =>
              onChange({
                address: NETWORK.testCelebrant,
                celebrantName: draft.celebrantName || words.celebrant.testName,
              })
            }
          >
            {words.celebrant.useTest}
          </Button>
          <p className="small-print text-ink-soft">{words.celebrant.testNote}</p>
        </div>
      </div>
      <p className="mt-7 text-lg font-[650]">{words.celebrant.fixed}</p>
      <div className="mt-6 flex gap-3">
        <Button tone="line" onClick={onBack}>
          {words.back}
        </Button>
        <Button type="submit" className="flex-1" disabled={check === "checking"}>
          {words.next}
        </Button>
      </div>
    </form>
  );
}

function Review({
  draft,
  onEdit,
  disabled,
  children,
}: {
  draft: Draft;
  onEdit: (step: number) => void;
  disabled: boolean;
  children: ReactNode;
}) {
  const row = "relative border-t border-ink/35 py-4 pr-24";
  const change = "absolute top-3 right-0";
  const edit = (step: number, what: string) => (
    <Button tone="bare" className="-mr-4" disabled={disabled} onClick={() => onEdit(step)}>
      {words.edit}
      <span className="sr-only">{what}</span>
    </Button>
  );
  return (
    <>
      <Title>{words.review.title}</Title>
      <dl className="mt-7">
        <div className={row}>
          <dt className="font-[620]">{words.party.name}</dt>
          <dd className="headline text-3xl [overflow-wrap:anywhere]">{draft.name}</dd>
          <dd className="mt-1.5">
            {copy.register.host(draft.hostName)}
            {draft.date ? `, ${longDate(draft.date)}` : ""}
          </dd>
          <dd className={change}>{edit(1, words.party.name)}</dd>
        </div>
        <div className={`${row} border-b`}>
          <dt className="font-[620]">{words.review.paidTo}</dt>
          <dd className="headline text-3xl [overflow-wrap:anywhere]">{draft.celebrantName}</dd>
          <dd className="typed mt-1.5 break-all">{draft.address}</dd>
          <dd className={change}>{edit(2, words.review.paidTo)}</dd>
        </div>
      </dl>
      <p className="mt-5 text-lg font-[650]">{words.celebrant.fixed}</p>
      {children}
    </>
  );
}

const Title = ({ children }: { children: ReactNode }) => (
  <h2 className="display mt-2 text-[clamp(2.7rem,10vw,4.6rem)]">{children}</h2>
);

const Spinner = () => <LoaderCircle aria-hidden="true" className="size-5 animate-spin" />;

const Trouble = ({ children }: { children: ReactNode }) => (
  <p role="alert" className="mt-4 flex gap-2.5 font-[620] text-bad">
    <TriangleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
    {children}
  </p>
);
