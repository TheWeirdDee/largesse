import type { Metadata } from "next";
import { PageShell } from "@/components/page-shell";
import { RecoverDesk } from "@/components/recover/recover-desk";
import { copy } from "@/content/copy";

export const metadata: Metadata = { title: copy.recover.pageTitle };

export default function RecoverPage() {
  return (
    <PageShell>
      <RecoverDesk />
    </PageShell>
  );
}
