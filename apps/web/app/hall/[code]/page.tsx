import type { Metadata } from "next";
import { HallScreen } from "@/components/party/hall-screen";
import { copy } from "@/content/copy";
import { cleanCode } from "@/lib/party/codes";

export const metadata: Metadata = { title: copy.hall.pageTitle };

export default async function HallPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <HallScreen code={cleanCode(code)} />;
}
