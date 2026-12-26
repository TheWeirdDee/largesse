import type { Metadata } from "next";
import { HostForm } from "@/components/host/host-form";
import { PageShell } from "@/components/page-shell";
import { copy } from "@/content/copy";

export const metadata: Metadata = { title: copy.createParty.pageTitle };

export default function HostPage() {
  return (
    <PageShell>
      <HostForm />
    </PageShell>
  );
}
