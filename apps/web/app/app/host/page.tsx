import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { HostForm } from "@/components/host/host-form";
import { copy } from "@/content/copy";

export const metadata: Metadata = { title: copy.createParty.pageTitle };

export default function HostPage() {
  return (
    <AppShell>
      <HostForm />
    </AppShell>
  );
}
