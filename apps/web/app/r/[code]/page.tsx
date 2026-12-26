import type { Metadata } from "next";
import { PageShell } from "@/components/page-shell";
import { Register } from "@/components/register/register";
import { copy } from "@/content/copy";
import { cleanCode } from "@/lib/party/codes";

export const metadata: Metadata = { title: copy.register.pageTitle };

export default async function RegisterPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return (
    <PageShell>
      <Register code={cleanCode(code)} />
    </PageShell>
  );
}
