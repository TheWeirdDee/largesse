import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { preload } from "react-dom";
import { copy } from "@/content/copy";
import { fonts } from "./fonts";
import "./globals.css";

const site = process.env.NEXT_PUBLIC_SITE_URL;

export const metadata: Metadata = {
  title: { default: `${copy.site.name}. ${copy.site.line}`, template: `%s | ${copy.site.name}` },
  description: copy.site.description,
  openGraph: { siteName: copy.site.name, type: "website" },
  twitter: { card: "summary_large_image" },
  // Vercel fills this in by itself. Anywhere else, shared pictures need the site's address.
  ...(site ? { metadataBase: new URL(site) } : {}),
};

export const viewport: Viewport = { themeColor: "#3d482d", viewportFit: "cover" };

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Every page is drawn when it's asked for, because its scripts carry a number made for one answer.
  await connection();
  // Behind nearly everything, so it's asked for early, but after what the page is about.
  preload("/textures/grain.webp", { as: "image" });
  return (
    <html lang="en" className={fonts}>
      <body>{children}</body>
    </html>
  );
}
