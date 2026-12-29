import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { HostConsole } from "@/components/host/host-console";
import { copy } from "@/content/copy";
import { cleanCode } from "@/lib/party/codes";

export const metadata: Metadata = {
  title: copy.console.pageTitle,
  robots: { index: false },
};

export default async function HostConsolePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return (
    <AppShell busy>
      <HostConsole code={cleanCode(code)} />
    </AppShell>
  );
}
