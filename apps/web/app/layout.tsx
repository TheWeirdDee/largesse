import "@fontsource-variable/figtree";
import "@fontsource/caprasimo";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { PreviewBar } from "@/components/preview-bar";
import { copy } from "@/content/copy";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: copy.site.name, template: `%s | ${copy.site.name}` },
  description: copy.site.description,
};

export const viewport: Viewport = { themeColor: "#07231a" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <PreviewBar />
        {children}
      </body>
    </html>
  );
}
