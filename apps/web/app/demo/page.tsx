import type { Metadata } from "next";
import { DemoDesk } from "@/components/party/demo-desk";
import { SiteHeader } from "@/components/site-header";
import { copy } from "@/content/copy";

export const metadata: Metadata = { title: copy.demo.title };

export default function DemoPage() {
  return (
    <div className="flex min-h-[calc(100svh-1.75rem)] flex-col">
      <SiteHeader />
      <main id="content" className="flex flex-1 flex-col">
        <DemoDesk />
      </main>
    </div>
  );
}
