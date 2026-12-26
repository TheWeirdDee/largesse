import { formatDollars, parseAmount } from "@largesse/core/money";
import type { Metadata } from "next";
import { PageShell } from "@/components/page-shell";
import { copy } from "@/content/copy";
import { type Run, runs, seconds } from "@/lib/evidence";
import { explorerTransaction, shorten } from "@/lib/network";

export const metadata: Metadata = { title: copy.evidence.title };

const kinds: Record<string, string> = copy.evidence.kinds;
const results: Record<string, string> = copy.evidence.results;
const date = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export default function EvidencePage() {
  const { columns } = copy.evidence;
  return (
    <PageShell>
      <div className="shell py-12 lg:py-16">
        <h1 className="font-display text-5xl leading-[1.05] sm:text-6xl">{copy.evidence.title}</h1>
        <p className="mt-4 max-w-2xl text-lg">{copy.evidence.intro}</p>
        <p className="mt-2 max-w-2xl text-quiet">{copy.evidence.notMeasured}</p>
        {runs.length === 0 ? (
          <p className="mt-10 text-lg font-semibold">{copy.evidence.empty}</p>
        ) : (
          <table className="mt-10 block w-full border-b-2 border-ink text-left lg:table">
            <thead className="hidden border-b-2 border-ink lg:table-header-group">
              <tr className="[&>th]:py-3 [&>th]:pr-6 [&>th]:align-bottom [&>th]:font-semibold">
                <th scope="col">{columns.kind}</th>
                <th scope="col">{copy.evidence.what}</th>
                <th scope="col">{columns.channels}</th>
                <th scope="col">{columns.total}</th>
                <th scope="col">{columns.open}</th>
                <th scope="col">{columns.settle}</th>
                <th scope="col">{columns.transactions}</th>
                <th scope="col">{columns.result}</th>
              </tr>
            </thead>
            <tbody className="block lg:table-row-group">
              {runs.map((run) => (
                <Row key={run.id} run={run} />
              ))}
            </tbody>
          </table>
        )}
      </div>
    </PageShell>
  );
}

function Row({ run }: { run: Run }) {
  const { columns } = copy.evidence;
  const time = (ms: number | null) => (ms === null ? null : copy.evidence.seconds(seconds(ms)));
  return (
    <tr className="grid grid-cols-2 gap-x-6 gap-y-2 border-t border-rule py-5 xs:grid-cols-3 lg:table-row lg:[&>td]:py-4 lg:[&>td]:pr-6 lg:[&>td]:align-top">
      <td className="col-span-full lg:whitespace-nowrap">
        <span className="font-display text-xl">{kinds[run.kind] ?? run.kind}</span>
        <span className="ml-3 text-sm text-quiet lg:ml-0 lg:block">
          {date.format(new Date(run.date))}
        </span>
      </td>
      <td className="col-span-full max-w-md">{run.what}</td>
      <Cell label={columns.channels} value={run.channels?.toString() ?? null} />
      <Cell
        label={columns.total}
        value={run.total === null ? null : formatDollars(parseAmount(run.total))}
      />
      <Cell label={columns.open} value={time(run.openMs)} />
      <Cell label={columns.settle} value={time(run.settleMs)} />
      <td className="col-span-full lg:whitespace-nowrap">
        {run.transactions.map((transaction) => (
          <a
            key={transaction.hash}
            href={explorerTransaction(transaction.hash)}
            target="_blank"
            rel="noreferrer"
            className="mr-5 inline-block py-1 underline underline-offset-4 lg:mr-0 lg:block lg:py-0"
          >
            {transaction.label} <span className="text-quiet">{shorten(transaction.hash, 4)}</span>
          </a>
        ))}
      </td>
      <td
        className={`col-span-full font-semibold ${run.result === "fail" ? "text-coral-deep" : "text-fern"}`}
      >
        {results[run.result] ?? run.result}
      </td>
    </tr>
  );
}

/** Hides its label on wide screens, where the column has one, and itself on small ones when empty. */
function Cell({ label, value }: { label: string; value: string | null }) {
  return (
    <td className={value === null ? "hidden lg:table-cell" : ""}>
      <span className="block text-sm text-quiet lg:hidden">{label}</span>
      {value}
    </td>
  );
}
