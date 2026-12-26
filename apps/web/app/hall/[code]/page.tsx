import { HallScreen } from "@/components/hall/hall-screen";
import { copy } from "@/content/copy";
import { cleanCode } from "@/lib/party/codes";
import { lookAt, partyMetadata } from "@/lib/party/look";

interface Props {
  params: Promise<{ code: string }>;
}

export const generateMetadata = async ({ params }: Props) =>
  partyMetadata((await params).code, copy.hall.pageTitle);

export default async function HallPage({ params }: Props) {
  const code = cleanCode((await params).code);
  return <HallScreen code={code} first={await lookAt(code)} />;
}
