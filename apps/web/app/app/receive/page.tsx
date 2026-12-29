import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { ReceiveDesk } from "@/components/receive/receive-desk";
import { copy } from "@/content/copy";

export const metadata: Metadata = { title: copy.receive.pageTitle };

export default function ReceivePage() {
  return (
    <AppShell>
      <ReceiveDesk />
    </AppShell>
  );
}
