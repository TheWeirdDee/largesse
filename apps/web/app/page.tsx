import { Closing } from "@/components/landing/closing";
import { Hero } from "@/components/landing/hero";
import { Problem } from "@/components/landing/problem";
import { Showcase } from "@/components/landing/showcase";
import { Story } from "@/components/landing/story";
import { Trust } from "@/components/landing/trust";
import { Who } from "@/components/landing/who";
import { Why } from "@/components/landing/why";
import { PageShell } from "@/components/page-shell";

const BELOW = { Problem, Story, Showcase, Trust, Who, Why, Closing };

/**
 * The product in the order somebody would tell it: what it is, what's missing without it, how a
 * party goes, a try, where the money goes, who it's for and why it can be believed. Everything
 * longer is under the hood.
 */
export default function LandingPage() {
  return (
    <PageShell front>
      <Hero />
      {Object.entries(BELOW).map(([name, Section]) => (
        <div key={name} className="later">
          <Section />
        </div>
      ))}
    </PageShell>
  );
}
