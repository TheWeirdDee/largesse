import type { Metadata } from "next";
import { HostConsole } from "@/components/host/host-console";
import { PageShell } from "@/components/page-shell";
import { copy } from "@/content/copy";
import { cleanCode } from "@/lib/party/codes";

export const metadata: Metadata = {
  title: copy.console.pageTitle,
  robots: { index: false },
};

export default async function HostConsolePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return (
    <PageShell>
      <HostConsole code={cleanCode(code)} />
    </PageShell>
  );
}
