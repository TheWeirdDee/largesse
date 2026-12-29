import type { NextConfig } from "next";

/** The content security policy differs from page to page, and comes from `proxy.ts`. */
const HEADERS = {
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  // A host's link carries their key after the #, and the rest of an address is nobody's business.
  "Referrer-Policy": "strict-origin",
  "Strict-Transport-Security": "max-age=31536000",
  "X-Content-Type-Options": "nosniff",
};

/** Where the product was before it moved under /app. Invitations printed on paper still say so. */
const MOVED = {
  "/join": "/app",
  "/demo": "/app/demo",
  "/host": "/app/host",
  "/host/:code": "/app/host/:code",
  "/recover": "/app/recover",
  "/receive": "/app/receive",
  "/r/:code": "/app/r/:code",
};

const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  reactStrictMode: true,
  // A page somebody has just seen, or that a menu fetched ahead, is there at once. What changes
  // during a party comes over the live connection and not from the page.
  experimental: { staleTimes: { dynamic: 300, static: 300 } },
  // The browser carries what follows a # along, so a host's old link still opens their party.
  redirects: async () =>
    Object.entries(MOVED).map(([source, destination]) => ({
      source,
      destination,
      permanent: true,
    })),
  headers: async () => [
    {
      source: "/:path*",
      headers: Object.entries(HEADERS).map(([key, value]) => ({ key, value })),
    },
    {
      // Drawings, photographs and sounds hardly ever change. Asking again on every page took a
      // phone far from the server a fifth of a second each.
      source: "/:kind(notes|photos|textures|sound)/:file*",
      headers: [
        { key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=2592000" },
      ],
    },
  ],
};

export default config;
