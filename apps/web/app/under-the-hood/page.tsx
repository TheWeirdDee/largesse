import type { Metadata } from "next";
import Link from "next/link";
import { Architecture } from "@/components/landing/architecture";
import { Business } from "@/components/landing/business";
import { Original } from "@/components/landing/original";
import { Proof } from "@/components/landing/proof";
import { WhyStellar } from "@/components/landing/why-stellar";
import { PageShell } from "@/components/page-shell";
import { architecture } from "@/content/architecture";
import { copy } from "@/content/copy";
import { business, hood, original, stellar } from "@/content/landing";
import { runById } from "@/lib/evidence";

export const metadata: Metadata = { title: hood.pageTitle };

const sections = [
  { id: "steps", title: architecture.title },
  { id: "stellar", title: stellar.title },
  { id: "notes", title: original.title },
  { id: "tests", title: copy.landing.proof.title },
  { id: "business", title: business.link },
] as const;

export default function UnderTheHoodPage() {
  /** How long one ordinary payment took, measured on testnet. */
  const each = runById("baseline")?.settleMs;
  return (
    <PageShell>
      <header className="ground-olive">
        <div className="shell pt-12 pb-10 lg:pt-20 lg:pb-14">
          <h1 className="display text-[clamp(3.4rem,14vw,10rem)]">{hood.title}</h1>
          <p className="mt-6 max-w-2xl text-xl lg:text-2xl">{hood.intro}</p>
          <nav aria-label={hood.label} className="mt-6">
            <ul className="flex flex-wrap gap-x-7">
              {sections.map(({ id, title }) => (
                <li key={id}>
                  <Link
                    href={`#${id}`}
                    className="link inline-flex min-h-11 items-center font-[640]"
                  >
                    {title}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </header>
      <Architecture />
      <div className="later">
        <WhyStellar />
      </div>
      <div className="later">{each ? <Original secondsEach={each / 1000} /> : null}</div>
      <div className="later">
        <Proof />
      </div>
      <div className="later">
        <Business />
      </div>
    </PageShell>
  );
}
