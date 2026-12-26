import type { Metadata } from "next";
import { PageShell } from "@/components/page-shell";
import { Register } from "@/components/party/register";
import { copy } from "@/content/copy";
import { cleanCode } from "@/lib/party/codes";

export const metadata: Metadata = { title: copy.register.title };

export default async function RegisterPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return (
    <PageShell>
      <Register code={cleanCode(code)} />
    </PageShell>
  );
}
