import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { RecoverDesk } from "@/components/recover/recover-desk";
import { copy } from "@/content/copy";

export const metadata: Metadata = { title: copy.recover.pageTitle };

export default function RecoverPage() {
  return (
    <AppShell>
      <RecoverDesk />
    </AppShell>
  );
}
