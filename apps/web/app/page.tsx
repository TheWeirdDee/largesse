import { Architecture } from "@/components/landing/architecture";
import { Business } from "@/components/landing/business";
import { Closing } from "@/components/landing/closing";
import { Hero } from "@/components/landing/hero";
import { Moment } from "@/components/landing/moment";
import { Original } from "@/components/landing/original";
import { Others } from "@/components/landing/others";
import { Proof } from "@/components/landing/proof";
import { Showcase } from "@/components/landing/showcase";
import { Story } from "@/components/landing/story";
import { Transfer } from "@/components/landing/transfer";
import { Trust } from "@/components/landing/trust";
import { Who } from "@/components/landing/who";
import { WhyStellar } from "@/components/landing/why-stellar";
import { PageShell } from "@/components/page-shell";
import { runById } from "@/lib/evidence";

export default function LandingPage() {
  /** How long one ordinary payment took, measured on testnet. */
  const each = runById("baseline")?.settleMs;
  return (
    <PageShell>
      <Hero />
      <Moment />
      <Transfer />
      <Showcase />
      <Story />
      <Who />
      <Others />
      <Trust />
      <WhyStellar />
      <Architecture />
      {each ? <Original secondsEach={each / 1000} /> : null}
      <Business />
      <Proof />
      <Closing />
    </PageShell>
  );
}
