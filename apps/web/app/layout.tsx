import "@fontsource-variable/archivo/standard.css";
import "@fontsource/courier-prime";
import "@fontsource/courier-prime/700.css";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { copy } from "@/content/copy";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: `${copy.site.name}. ${copy.site.line}`, template: `%s | ${copy.site.name}` },
  description: copy.site.description,
};

export const viewport: Viewport = { themeColor: "#3d482d", viewportFit: "cover" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
