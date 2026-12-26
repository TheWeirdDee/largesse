import type { Metadata } from "next";
import { PageShell } from "@/components/page-shell";
import { HostConsole } from "@/components/party/host-console";
import { copy } from "@/content/copy";
import { cleanCode } from "@/lib/party/codes";

export const metadata: Metadata = {
  title: copy.createParty.title,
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
