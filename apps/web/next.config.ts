import type { NextConfig } from "next";

const HEADERS = {
  "Content-Security-Policy":
    "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  // A host's link carries their key after the #, and the rest of an address is nobody's business.
  "Referrer-Policy": "strict-origin",
  "Strict-Transport-Security": "max-age=31536000",
  "X-Content-Type-Options": "nosniff",
};

const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  reactStrictMode: true,
  headers: async () => [
    {
      source: "/:path*",
      headers: Object.entries(HEADERS).map(([key, value]) => ({ key, value })),
    },
  ],
};

export default config;
