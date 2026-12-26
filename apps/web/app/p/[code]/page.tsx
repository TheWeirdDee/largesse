import type { Metadata } from "next";
import { GuestApp } from "@/components/guest/guest-app";
import { copy } from "@/content/copy";
import { cleanCode } from "@/lib/party/codes";

export const metadata: Metadata = { title: copy.guest.pageTitle };

export default async function GuestPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <GuestApp code={cleanCode(code)} />;
}
