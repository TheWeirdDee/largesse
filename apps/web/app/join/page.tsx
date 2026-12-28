import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { ButtonLink } from "@/components/button";
import { JoinForm } from "@/components/join-form";
import { copy } from "@/content/copy";

const words = copy.join;

export const metadata: Metadata = { title: words.title };

export default function JoinPage() {
  return (
    <AppShell>
      <div className="mx-auto w-full max-w-3xl px-[clamp(1rem,3.4vw,3rem)] py-10 lg:py-20">
        <h1 className="display max-w-[8em] text-[clamp(3rem,12vw,7rem)]">{words.title}</h1>
        <p className="mt-6 text-xl">{words.intro}</p>
        <JoinForm className="mt-9" />
        <div className="mt-12 border-t-2 border-ink pt-5">
          <h2 className="headline text-2xl">{words.noCode}</h2>
          <p className="mt-2 text-lg">{words.noCodeHint}</p>
          <ButtonLink href="/demo" className="mt-5">
            {copy.site.nav.demo}
          </ButtonLink>
        </div>
      </div>
    </AppShell>
  );
}
