import { WovenTrim } from "@/components/brand";
import { ButtonLink, buttonClass } from "@/components/button";
import { JoinForm } from "@/components/join-form";
import { NoteFan } from "@/components/note";
import { PageShell } from "@/components/page-shell";
import { PlayHall } from "@/components/play-hall";
import { copy } from "@/content/copy";
import { biggestBatch } from "@/lib/evidence";
import { explorerTransaction } from "@/lib/network";

export default function LandingPage() {
  const { problem, programme, trust, last } = copy.landing;
  const batch = biggestBatch();

  return (
    <PageShell>
      <section className="bg-night text-ivory">
        <div className="shell grid items-center gap-x-12 gap-y-10 pt-8 pb-14 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:pt-12 lg:pb-20">
          <div>
            <h1 className="font-display text-[clamp(2.35rem,8.4vw,3.4rem)] leading-[1.04] lg:text-[clamp(2.75rem,4.5vw,4.25rem)]">
              {copy.landing.line}
            </h1>
            <p className="mt-5 max-w-[34rem] text-lg text-mist">{copy.landing.paragraph}</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <ButtonLink href="/demo" tone="gold">
                {copy.landing.runDemo}
              </ButtonLink>
              <ButtonLink href="/host" tone="outlineDark">
                {copy.landing.startParty}
              </ButtonLink>
            </div>
            <div className="mt-8">
              <JoinForm />
            </div>
          </div>
          <PlayHall />
        </div>
      </section>
      <WovenTrim className="h-4" />

      <section className="shell grid gap-x-16 gap-y-6 py-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:py-24">
        <h2 className="font-display text-4xl leading-[1.08] sm:text-5xl">{problem.title}</h2>
        <div className="space-y-5 text-lg">
          {problem.lines.map((line) => (
            <p key={line}>{line}</p>
          ))}
          <p className="text-xl font-semibold">{problem.answer}</p>
        </div>
      </section>

      <section className="shell pb-16 lg:pb-24">
        <div className="border-y-2 border-ink bg-sheet px-5 py-8 sm:px-10 sm:py-12">
          <h2 className="text-center font-display text-3xl sm:text-4xl">{programme.title}</h2>
          <ol className="mt-8">
            {programme.items.map((item, i) => (
              <li
                key={item.title}
                className="grid gap-x-8 gap-y-1 border-t border-rule py-5 sm:grid-cols-[2.5rem_minmax(0,1fr)_minmax(0,1.5fr)] sm:py-6"
              >
                <span
                  aria-hidden="true"
                  className="hidden font-display text-2xl text-coral sm:block"
                >
                  {i + 1}
                </span>
                <div>
                  <h3 className="font-display text-xl sm:text-2xl">{item.title}</h3>
                  <p className="font-semibold text-coral">{item.who}</p>
                </div>
                <p className="text-lg">{item.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="bg-forest text-ivory">
        <div className="shell grid gap-x-16 gap-y-10 py-16 lg:grid-cols-2 lg:py-24">
          <div>
            <h2 className="font-display text-4xl leading-[1.08] sm:text-5xl">{trust.title}</h2>
            {batch ? (
              <p className="mt-8 max-w-md border-l-4 border-gold pl-4 text-lg text-mist">
                {trust.recorded(batch.guests, batch.seconds)}{" "}
                <a
                  href={explorerTransaction(batch.hash)}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-gold underline underline-offset-4"
                >
                  {trust.open}
                </a>
              </p>
            ) : null}
          </div>
          <div>
            <dl className="space-y-7">
              {trust.facts.map((fact) => (
                <div key={fact.title}>
                  <dt className="text-xl font-bold">{fact.title}</dt>
                  <dd className="mt-1 text-lg text-mist">{fact.text}</dd>
                </div>
              ))}
            </dl>
            <a href="/evidence" className={buttonClass("outlineDark", "mt-9")}>
              {trust.evidence}
            </a>
          </div>
        </div>
      </section>

      <section className="overflow-hidden bg-gold text-ink">
        <div className="shell flex flex-col gap-8 py-14 md:flex-row md:items-center md:justify-between lg:py-16">
          <div className="max-w-xl">
            <h2 className="font-display text-4xl leading-[1.08] sm:text-5xl">{last.title}</h2>
            <p className="mt-3 text-lg">{last.text}</p>
            <ButtonLink href="/demo" className="mt-6">
              {copy.landing.runDemo}
            </ButtonLink>
          </div>
          <NoteFan className="mx-auto md:mx-0" />
        </div>
      </section>
    </PageShell>
  );
}
