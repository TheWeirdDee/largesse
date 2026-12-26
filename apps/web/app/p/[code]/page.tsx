import { GuestApp } from "@/components/guest/guest-app";
import { copy } from "@/content/copy";
import { cleanCode } from "@/lib/party/codes";
import { lookAt, partyMetadata } from "@/lib/party/look";

interface Props {
  params: Promise<{ code: string }>;
}

export const generateMetadata = async ({ params }: Props) =>
  partyMetadata((await params).code, copy.guest.pageTitle);

export default async function GuestPage({ params }: Props) {
  const code = cleanCode((await params).code);
  return <GuestApp code={code} first={await lookAt(code)} />;
}
