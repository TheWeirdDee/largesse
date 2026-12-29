import { AppShell } from "@/components/app-shell";
import { Register } from "@/components/register/register";
import { copy } from "@/content/copy";
import { cleanCode } from "@/lib/party/codes";
import { lookAt, partyMetadata } from "@/lib/party/look";

interface Props {
  params: Promise<{ code: string }>;
}

export const generateMetadata = async ({ params }: Props) =>
  partyMetadata((await params).code, copy.register.pageTitle);

export default async function RegisterPage({ params }: Props) {
  const code = cleanCode((await params).code);
  return (
    <AppShell>
      <Register code={code} first={await lookAt(code)} />
    </AppShell>
  );
}
