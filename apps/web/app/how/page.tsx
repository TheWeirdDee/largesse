import { Check, X } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ButtonLink } from "@/components/button";
import { Note } from "@/components/note";
import { PageShell } from "@/components/page-shell";
import { copy } from "@/content/copy";
import styles from "./how.module.css";

const words = copy.how;

export const metadata: Metadata = { title: words.pageTitle };

/** One small drawing for each part, made of the same paper and notes as the product. */
const drawings: ReactNode[] = [
  <div key="deposit" className={styles.deposit}>
    <Note denomination={100} first />
    <Note denomination={20} first />
    <Note denomination={5} first />
  </div>,
  <ol key="signatures" className={`typed ${styles.totals}`}>
    {words.totals.map(({ note, total }) => (
      <li key={total}>
        <Note denomination={note} className={styles.money ?? ""} />
        <span>{total}</span>
      </li>
    ))}
  </ol>,
  <dl key="settlement" className={`typed ${styles.slip} ground-light`}>
    {words.slip.map(({ name, amount }) => (
      <div key={name}>
        <dt>{name}</dt>
        <dd>{amount}</dd>
      </div>
    ))}
  </dl>,
  <p key="wait" className={`figures ${styles.wait}`}>
    {words.wait}
  </p>,
];

export default function HowPage() {
  return (
    <PageShell>
      <header className="ground-olive">
        <div className="shell pt-12 pb-14 lg:pt-20 lg:pb-20">
          <h1 className="display text-[clamp(3.6rem,15vw,11rem)]">{words.title}</h1>
          <p className="mt-7 max-w-2xl text-xl lg:text-2xl">{words.intro}</p>
        </div>
      </header>

      <ol>
        {words.parts.map((part, i) => (
          <li key={part.title} className="border-b-2 border-ink">
            <div className="shell grid items-center gap-x-16 gap-y-7 py-11 md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:py-16">
              <div>
                <h2 className="display text-[clamp(2.8rem,9vw,6.5rem)]">{part.title}</h2>
                <p className="mt-5 max-w-xl text-lg lg:text-xl">{part.text}</p>
              </div>
              {drawings[i]}
            </div>
          </li>
        ))}
      </ol>

      <section className="ground-olive">
        <div className="shell py-14 lg:py-24">
          <h2 className="display max-w-4xl text-[clamp(2.6rem,9vw,5.6rem)]">{words.backTitle}</h2>
          <dl className="mt-9 border-b border-paper/35">
            {words.back.map(({ time, when, text }) => (
              <div
                key={time}
                className="grid gap-x-12 gap-y-3 border-t border-paper/35 py-6 md:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]"
              >
                <dt>
                  <span className="figures block text-[clamp(3rem,9vw,5rem)]">{time}</span>
                  <span className="mt-2 block text-lg font-[650]">{when}</span>
                </dt>
                <dd className="max-w-xl text-lg md:self-center lg:text-xl">{text}</dd>
              </div>
            ))}
          </dl>
          <Link
            href="/app/recover"
            className="link mt-6 inline-flex min-h-11 items-center font-[650]"
          >
            {copy.site.footer.recover}
          </Link>
        </div>
      </section>

      <section className="ground-light">
        <div className="shell py-14 lg:py-24">
          <h2 className="display text-[clamp(2.6rem,9vw,5.6rem)]">{words.trustTitle}</h2>
          <ul className="mt-9 grid gap-x-12 md:grid-cols-2">
            {words.trust.map(({ who, can, cannot }) => (
              <li key={who} className="border-t-2 border-ink py-6">
                <h3 className="headline text-3xl">{who}</h3>
                <p className="mt-4 flex gap-3 text-lg">
                  <Check
                    aria-hidden="true"
                    strokeWidth={3}
                    className="mt-1 size-5 shrink-0 text-good"
                  />
                  <span>
                    <b className="font-[700]">{words.can}</b> {can}
                  </span>
                </p>
                <p className="mt-3 flex gap-3 text-lg">
                  <X aria-hidden="true" strokeWidth={3} className="mt-1 size-5 shrink-0 text-bad" />
                  <span>
                    <b className="font-[700]">{words.cannot}</b> {cannot}
                  </span>
                </p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="ground-brick">
        <div className="shell grid gap-x-16 gap-y-6 py-14 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:py-24">
          <h2 className="display text-[clamp(2.6rem,9vw,5.6rem)]">{words.limitTitle}</h2>
          <div className="max-w-2xl space-y-5 text-lg lg:text-xl">
            <p>{words.limit}</p>
            {words.limitMore.map((text) => (
              <p key={text}>{text}</p>
            ))}
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3 pt-3">
              <ButtonLink href="/app/demo" tone="cream">
                {words.try}
              </ButtonLink>
              <Link
                href="/under-the-hood"
                className="link inline-flex min-h-11 items-center font-[650]"
              >
                {copy.site.footer.hood}
              </Link>
              <Link href="/evidence" className="link inline-flex min-h-11 items-center font-[650]">
                {copy.landing.proof.all}
              </Link>
            </div>
          </div>
        </div>
      </section>
    </PageShell>
  );
}
