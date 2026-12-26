import { Closing } from "@/components/landing/closing";
import { Hero } from "@/components/landing/hero";
import { Moment } from "@/components/landing/moment";
import { Proof } from "@/components/landing/proof";
import { Showcase } from "@/components/landing/showcase";
import { Story } from "@/components/landing/story";
import { Trust } from "@/components/landing/trust";
import { Who } from "@/components/landing/who";
import { PageShell } from "@/components/page-shell";

export default function LandingPage() {
  return (
    <PageShell>
      <Hero />
      <Moment />
      <Showcase />
      <Story />
      <Who />
      <Trust />
      <Proof />
      <Closing />
    </PageShell>
  );
}
