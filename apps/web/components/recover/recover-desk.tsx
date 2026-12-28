"use client";

import { formatDollars } from "@largesse/core/money";
import { SECONDS_PER_LEDGER } from "@largesse/core/wire";
import { ArrowUpRight, Check, Hourglass, LoaderCircle, TriangleAlert } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { copy } from "@/content/copy";
import { isContractAddress } from "@/lib/address";
import { explorerContract, explorerTransaction, shorten } from "@/lib/network";
import { type Slip, slips } from "@/lib/party/slips";
import { type Recovery, useRecovery } from "@/lib/party/use-recovery";
import type { Wallet } from "@/lib/stellar/wallets";
import { Button } from "../button";
import { Field } from "../field";
import { HorizonLink } from "../horizon-link";
import { ReloadButton } from "../reload-button";
import { TestnetMark } from "../testnet-mark";
import styles from "./recover.module.css";

const words = copy.recover;
const names = copy.guest.budget.walletNames;

/** Takes a budget back with nothing but a wallet and a public Stellar server. */
export function RecoverDesk() {
  const [saved, setSaved] = useState<Slip[]>([]);
  const [address, setAddress] = useState("");
  const [asked, setAsked] = useState(false);
  const recovery = useRecovery();
  const { look, found, problem, busy } = recovery;

  useEffect(() => {
    // Largesse pays for demo budgets, so there is nothing for a guest to take back from one.
    setSaved(slips.all().filter(({ demo }) => !demo));
    const linked = new URLSearchParams(window.location.search).get("budget");
    if (linked && isContractAddress(linked)) {
      setAddress(linked);
      look(linked);
    }
  }, [look]);

  const open = useCallback(
    (channel: string) => {
      setAddress(channel);
      look(channel);
    },
    [look],
  );
  const valid = isContractAddress(address.trim());

  return (
    <div className={styles.layout}>
      <div className={`${styles.intro} ground-olive`}>
        <h1 className="display text-[clamp(3.2rem,12vw,7rem)]">{words.title}</h1>
        <p className="mt-6 max-w-lg text-xl">{words.intro}</p>
        <p className="mt-4 max-w-lg text-lg">{words.normally}</p>
        <TestnetMark className="mt-6" />
        <h2 className="mt-10 font-[700]">{words.how}</h2>
        <ol className="mt-2 max-w-lg border-b border-paper/35">
          {words.steps.map((step, i) => (
            <li key={step} className="flex gap-4 border-t border-paper/35 py-3 text-lg">
              <b className="figures w-6 shrink-0 text-2xl">{i + 1}</b>
              {step}
            </li>
          ))}
        </ol>
      </div>
      <div className={styles.sheet}>
        {found ? (
          <Budget recovery={recovery} />
        ) : (
          <>
            <Choices
              title={words.found}
              choices={saved.map(({ channel, party }) => ({ channel, name: party }))}
              busy={busy !== null}
              onOpen={open}
            />
            <form
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                setAsked(true);
                if (valid) look(address.trim());
              }}
            >
              <Field
                label={words.address}
                hint={words.addressHint}
                error={asked && !valid ? words.addressInvalid : null}
                value={address}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                className="typed !text-lg"
                onChange={(event) => setAddress(event.target.value.toUpperCase())}
              />
              <Button type="submit" className="mt-6 w-full" disabled={busy !== null}>
                {busy ? <Spinner /> : null}
                {busy ? words.looking : words.look}
              </Button>
            </form>
            {problem ? <Trouble>{words[problem]}</Trouble> : null}
            <div className="mt-10">
              {recovery.mine ? (
                <>
                  <Choices
                    title={words.mine}
                    choices={recovery.mine.map(({ channel, balance }) => ({
                      channel,
                      name: formatDollars(balance),
                    }))}
                    busy={busy !== null}
                    onOpen={open}
                  />
                  <MoveOut recovery={recovery} />
                </>
              ) : (
                <>
                  <h2 className="headline text-2xl">{words.lost}</h2>
                  <p className="mt-1">{words.lostHint}</p>
                  <Wallets recovery={recovery} onPick={recovery.search} />
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Choices({
  title,
  choices,
  busy,
  onOpen,
}: {
  title: string;
  choices: { channel: string; name: string }[];
  busy: boolean;
  onOpen: (channel: string) => void;
}) {
  if (choices.length === 0) return null;
  return (
    <section className="mb-10">
      <h2 className="headline text-3xl">{title}</h2>
      <ul className="mt-4 border-b border-ink/35">
        {choices.map(({ channel, name }) => (
          <li
            key={channel}
            className="flex items-center justify-between gap-4 border-t border-ink/35 py-3"
          >
            <span className="min-w-0">
              <span className="block truncate text-lg font-[680]">{name}</span>
              <span className="typed">{shorten(channel)}</span>
            </span>
            <Button tone="line" size="small" disabled={busy} onClick={() => onOpen(channel)}>
              {words.open}
              <span className="sr-only"> {name}</span>
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A passkey only works on this site. This moves its money to a wallet that works anywhere. */
function MoveOut({ recovery }: { recovery: Recovery }) {
  const { purse, moved, move, busy, approve } = recovery;
  const [to, setTo] = useState("");
  return (
    <section>
      {moved ? (
        <p role="status" className="mb-6 flex gap-3 text-lg font-[650] text-good">
          <Check aria-hidden="true" strokeWidth={3} className="mt-0.5 size-6 shrink-0" />
          <span>
            {words.moved(formatDollars(moved.amount), shorten(moved.to, 5))}{" "}
            <a
              href={explorerTransaction(moved.hash)}
              target="_blank"
              rel="noreferrer"
              className="link"
            >
              {copy.site.transaction}
            </a>
          </span>
        </p>
      ) : null}
      {purse ? (
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            move(to.trim());
          }}
        >
          <h2 className="headline text-3xl">{words.purse(formatDollars(purse.dollars))}</h2>
          <p className="mt-2 mb-5">{words.purseHint}</p>
          <Field
            label={words.moveTo}
            hint={words.moveToHint}
            value={to}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            className="typed !text-lg"
            onChange={(event) => setTo(event.target.value.toUpperCase())}
          />
          {approve ? (
            <Button className="mt-6 w-full" onClick={approve}>
              {copy.guest.budget.open("your passkey")}
            </Button>
          ) : (
            <Button type="submit" className="mt-6 w-full" disabled={busy !== null || to === ""}>
              {busy ? <Spinner /> : null}
              {busy === "confirm"
                ? words.working
                : busy
                  ? words.preparing
                  : words.move(formatDollars(purse.dollars))}
            </Button>
          )}
        </form>
      ) : null}
    </section>
  );
}

function Wallets({ recovery, onPick }: { recovery: Recovery; onPick: (wallet: Wallet) => void }) {
  if (recovery.broken) {
    return (
      <>
        <Trouble>{words.walletsBroken}</Trouble>
        <div className="mt-4">
          <ReloadButton />
        </div>
      </>
    );
  }
  return (
    <ul className="mt-3 border-b border-ink/35">
      {recovery.wallets.map((one) => (
        <li key={one.id} className="border-t border-ink/35">
          <button
            type="button"
            disabled={recovery.busy !== null}
            onClick={() => onPick(one)}
            className="flex min-h-15 w-full items-center justify-between gap-4 py-2 text-left hover:bg-ink/6"
          >
            <span>
              <span className="block text-xl font-[700]">{names[one.id]}</span>
              <span className="small-print">{copy.guest.budget.wallets[one.id]}</span>
            </span>
            <ArrowUpRight aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
}

/** "11 hours 40 minutes", counted from ledgers. */
function waitFor(ledgers: number): string {
  const minutes = Math.max(1, Math.ceil((ledgers * SECONDS_PER_LEDGER) / 60));
  const hours = Math.floor(minutes / 60);
  const part = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;
  if (hours === 0) return part(minutes, "minute");
  const rest = minutes % 60;
  return rest === 0 ? part(hours, "hour") : `${part(hours, "hour")} ${part(rest, "minute")}`;
}

function Budget({ recovery }: { recovery: Recovery }) {
  const { found, wallet, connect, busy, approve, problem, result } = recovery;
  if (!found) return null;
  const { budget, latestLedger, canReceive } = found;
  const { closesAt, balance, channel, funder } = budget;
  const empty = balance === 0n;
  const ready = !empty && closesAt !== null && closesAt <= latestLedger;
  const waiting = !empty && closesAt !== null && !ready;

  let state: string = words.states.open;
  if (empty) state = words.states.empty;
  else if (ready) state = words.states.ready;
  else if (waiting) state = words.states.waiting(waitFor(closesAt - latestLedger));

  return (
    <section>
      <p className="font-[650]">{words.holds}</p>
      <p className="figures mt-1 text-[clamp(4.5rem,18vw,8rem)]">{formatDollars(balance)}</p>
      <p role="status" className="mt-4 text-xl font-[650]">
        {state}
      </p>
      <dl className="mt-6 space-y-3 border-y border-ink/35 py-4">
        <div>
          <dt className="font-[620]">{copy.guest.spray.contract}</dt>
          <dd>
            <a
              href={explorerContract(channel)}
              target="_blank"
              rel="noreferrer"
              className="typed link inline-flex min-h-11 items-center gap-1.5"
            >
              {shorten(channel, 8)}
              <ArrowUpRight aria-hidden="true" className="size-4" />
              <span className="sr-only">{copy.site.opensNew}</span>
            </a>
          </dd>
        </div>
        <div>
          <dt className="font-[620]">{words.funder}</dt>
          <dd className="typed">{shorten(funder, 8)}</dd>
        </div>
      </dl>

      {empty || canReceive ? null : (
        <p role="status" className="mt-6 flex gap-3 text-lg font-[650]">
          <Hourglass aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-wait" />
          {words.cannotReceive}
        </p>
      )}
      {result ? (
        <p role="status" className="mt-6 flex gap-3 text-lg font-[650] text-good">
          <Check aria-hidden="true" strokeWidth={3} className="mt-0.5 size-6 shrink-0" />
          <span>
            {
              {
                ask: words.asked,
                take: words.done(formatDollars(result.taken)),
                accept: words.accepted,
              }[result.step]
            }{" "}
            <a
              href={explorerTransaction(result.hash)}
              target="_blank"
              rel="noreferrer"
              className="link"
            >
              {copy.site.transaction}
            </a>{" "}
            <HorizonLink hash={result.hash} />
          </span>
        </p>
      ) : null}

      <div className="mt-7">
        {approve && wallet ? (
          <Button className="w-full" onClick={approve}>
            {copy.guest.budget.open(wallet.wallet.name)}
          </Button>
        ) : busy ? (
          <p role="status" className="flex items-center gap-3 text-lg font-[650]">
            <Spinner /> {busy === "confirm" ? words.working : words.preparing}
          </p>
        ) : empty || (waiting && canReceive) ? null : wallet ? (
          !canReceive ? (
            <Button className="w-full" onClick={recovery.accept}>
              {words.accept}
            </Button>
          ) : ready ? (
            <Button className="w-full" onClick={recovery.take}>
              {words.take(formatDollars(balance))}
            </Button>
          ) : (
            <>
              <Button className="w-full" onClick={recovery.ask}>
                {words.ask}
              </Button>
              <p className="mt-3">{words.askHint}</p>
            </>
          )
        ) : (
          <>
            <h2 className="headline text-2xl">{words.connect}</h2>
            <Wallets recovery={recovery} onPick={connect} />
          </>
        )}
      </div>
      {problem ? <Trouble>{words[problem]}</Trouble> : null}
      {busy ? null : (
        <Button tone="bare" className="mt-6 -ml-4" onClick={recovery.forget}>
          {words.another}
        </Button>
      )}
    </section>
  );
}

const Spinner = () => <LoaderCircle aria-hidden="true" className="size-5 animate-spin" />;

const Trouble = ({ children }: { children: ReactNode }) => (
  <p role="alert" className="mt-5 flex gap-2.5 text-lg font-[620] text-bad">
    <TriangleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
    {children}
  </p>
);
