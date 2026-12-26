import type { Metadata } from "next";
import { PageShell } from "@/components/page-shell";
import { HostForm } from "@/components/party/host-form";
import { copy } from "@/content/copy";

export const metadata: Metadata = { title: copy.createParty.title };

export default function HostPage() {
  return (
    <PageShell>
      <div className="shell grid gap-x-16 gap-y-8 py-12 lg:grid-cols-[minmax(0,4fr)_minmax(0,6fr)] lg:py-20">
        <div>
          <h1 className="font-display text-5xl leading-[1.05] sm:text-6xl">
            {copy.createParty.title}
          </h1>
          <p className="mt-4 max-w-md text-lg">{copy.createParty.intro}</p>
        </div>
        <HostForm />
      </div>
    </PageShell>
  );
}
