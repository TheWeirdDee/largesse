import type { Metadata } from "next";
import { DemoDesk } from "@/components/demo/demo-desk";
import { copy } from "@/content/copy";

export const metadata: Metadata = { title: copy.demo.pageTitle };

export default function DemoPage() {
  return <DemoDesk />;
}
