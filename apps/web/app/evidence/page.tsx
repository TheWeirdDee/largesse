import { formatDollars, parseAmount } from "@largesse/core/money";
import { ArrowUpRight, Check, Minus, X } from "lucide-react";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { HorizonLink } from "@/components/horizon-link";
import { PageShell } from "@/components/page-shell";
import { copy } from "@/content/copy";
import {
  live,
  pending,
  phone,
  type Run,
  runs,
  type Suite,
  seconds,
  speed,
  suitesIn,
  updated,
} from "@/lib/evidence";
import { explorerTransaction, shorten } from "@/lib/network";

const words = copy.evidence;

export const metadata: Metadata = { title: words.pageTitle };

const results: Record<string, string> = words.results;
const date = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

const day = (on: string) => date.format(new Date(on));

/** Everything on the page, in the order of the contents at the top. */
const PARTS = [
  "live",
  "phone",
  "deployed",
  "separate",
  "simulated",
  "code",
  "performance",
  "testnet",
  "pending",
] as const;
type Part = (typeof PARTS)[number];

export default function EvidencePage() {
  const { groups } = words;
  const lines: Record<Part, ReactNode[]> = {
    live: live.map((run) => (
      <Entry
        key={run.id}
        on={run.date}
        result={run.result}
        what={run.what}
        facts={[
          words.guests(run.guests),
          words.notes(run.notes),
          formatDollars(BigInt(run.total)),
          words.settledIn(seconds(run.settleMs)),
        ]}
        links={run.transactions.map((hash) => ({ label: words.columns.settlement, hash }))}
      />
    )),
    phone: phone.map(recorded),
    deployed: suitesIn("deployed").map(counted),
    separate: suitesIn("separate").map(counted),
    simulated: suitesIn("simulated").map(counted),
    code: suitesIn("code").map(counted),
    performance: speed.map((one) => (
      <Plain key={one.what} title={one.what} value={one.value}>
        {one.conditions}
      </Plain>
    )),
    testnet: runs.map(recorded),
    pending: pending.map((line) => (
      <li key={line} className="headline border-t border-ink/35 py-4 text-2xl">
        {line}
      </li>
    )),
  };
  return (
    <PageShell>
      <header className="ground-olive">
        <div className="shell grid items-end gap-x-14 gap-y-9 pt-12 pb-12 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:pt-16 lg:pb-16">
          <div>
            <h1 className="display max-w-[8em] text-[clamp(3.4rem,11vw,8rem)]">{words.title}</h1>
            <p className="mt-7 max-w-xl text-xl">{words.intro}</p>
            <p className="mt-3 text-xl font-[680]">{words.updated(day(updated))}</p>
          </div>
          <nav aria-label={words.contents}>
            <ul className="border-b border-paper/30">
              {PARTS.map((part) => (
                <li key={part}>
                  <a
                    href={`#${part}`}
                    className="flex min-h-11 items-center border-t border-paper/30 font-[620] hover:bg-paper/10"
                  >
                    {groups[part]}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </header>
      {PARTS.map((part) => (
        <Group
          key={part}
          id={part}
          title={groups[part]}
          text={groups[`${part}Text`]}
          {...(part === "testnet" ? { after: words.limits } : {})}
        >
          {lines[part]}
        </Group>
      ))}
    </PageShell>
  );
}

const recorded = (run: Run) => (
  <Entry
    key={run.id}
    on={run.date}
    result={run.result}
    what={run.what}
    facts={[
      run.total === null ? null : formatDollars(parseAmount(run.total)),
      run.openMs === null ? null : words.seconds(seconds(run.openMs)),
      run.settleMs === null ? null : words.seconds(seconds(run.settleMs)),
    ].filter((fact) => fact !== null)}
    links={run.transactions}
  />
);

const counted = (suite: Suite) => (
  <Plain
    key={suite.name}
    title={suite.name}
    value={words.tests(suite.tests)}
    note={words.passed(day(suite.day))}
  >
    {suite.what}
  </Plain>
);

function Group({
  id,
  title,
  text,
  after,
  children,
}: {
  id: string;
  title: string;
  text: string;
  after?: string;
  children: ReactNode[];
}) {
  return (
    <section id={id} className="scroll-mt-0 border-t-2 border-ink first-of-type:border-t-0">
      <div className="shell grid gap-x-14 gap-y-6 py-12 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:py-16">
        <div className="lg:sticky lg:top-8 lg:self-start">
          <h2 className="headline text-[clamp(2.2rem,7vw,3.6rem)]">{title}</h2>
          <p className="mt-3 max-w-sm text-lg">{text}</p>
        </div>
        <div>
          <ul className="border-b border-ink/35">
            {children.length > 0 ? (
              children
            ) : (
              <li className="border-t border-ink/35 py-4 text-lg font-[620]">{words.empty}</li>
            )}
          </ul>
          {after ? <p className="mt-5 max-w-2xl text-lg">{after}</p> : null}
        </div>
      </div>
    </section>
  );
}

function Entry({
  on,
  result,
  what,
  facts,
  links,
}: {
  on: string;
  result: string;
  what: string;
  facts: string[];
  links: { label: string; hash: string }[];
}) {
  const Icon = result === "fail" ? X : result === "refused" ? Minus : Check;
  return (
    <li className="grid gap-x-8 gap-y-2 border-t border-ink/35 py-5 md:grid-cols-[minmax(0,1fr)_15rem]">
      <div>
        <p className="max-w-xl text-lg leading-snug font-[620]">{what}</p>
        {facts.length > 0 ? (
          <p className="mt-2 flex flex-wrap gap-x-5 text-lg tabular-nums">
            {facts.map((fact) => (
              <span key={fact}>{fact}</span>
            ))}
          </p>
        ) : null}
      </div>
      <div>
        <p
          className={`flex items-center gap-1.5 font-[680] ${result === "fail" ? "text-bad" : "text-good"}`}
        >
          <Icon aria-hidden="true" strokeWidth={3} className="size-4.5 shrink-0" />
          {results[result] ?? result}
        </p>
        <p className="typed">{day(on)}</p>
        {links.map(({ label, hash }) => (
          <div key={hash} className="typed flex flex-wrap items-center gap-x-4">
            <a
              href={explorerTransaction(hash)}
              target="_blank"
              rel="noreferrer"
              className="link flex min-h-11 items-center gap-1.5 md:min-h-8"
            >
              {label} {shorten(hash, 4)}
              <ArrowUpRight aria-hidden="true" className="size-4" />
              <span className="sr-only">{copy.site.opensNew}</span>
            </a>
            <HorizonLink hash={hash} />
          </div>
        ))}
      </div>
    </li>
  );
}

const Plain = ({
  title,
  value,
  note,
  children,
}: {
  title: string;
  value: string;
  note?: string;
  children: ReactNode;
}) => (
  <li className="grid gap-x-8 gap-y-1 border-t border-ink/35 py-4 md:grid-cols-[minmax(0,1fr)_15rem]">
    <div>
      <h3 className="text-lg font-[680]">{title}</h3>
      <p className="max-w-xl">{children}</p>
    </div>
    <div>
      <p className="figures text-3xl">{value}</p>
      {note ? <p className="typed mt-1.5">{note}</p> : null}
    </div>
  </li>
);
