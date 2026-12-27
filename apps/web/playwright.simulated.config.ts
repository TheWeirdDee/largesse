import { defineConfig, devices } from "@playwright/test";

/**
 * The real site and the real party server over a pretend ledger, for the nights that go wrong.
 * Needs a build made without NEXT_PUBLIC_RELAY_URL. Uses no network, so it runs on every change.
 */
const channel = process.env.E2E_CHANNEL;
const SITE = "http://localhost:3100";

export default defineConfig({
  testDir: "e2e",
  testMatch: "*.simulated.ts",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  workers: 1,
  reporter: [["list"]],
  outputDir: "test-results",
  use: {
    ...devices["Desktop Chrome"],
    viewport: { width: 1440, height: 900 },
    baseURL: SITE,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    ...(channel ? { channel } : {}),
  },
  webServer: [
    {
      command: "pnpm --filter @largesse/relay simulate",
      url: "http://127.0.0.1:8788",
      env: { SITE },
      reuseExistingServer: false,
    },
    { command: "pnpm start --port 3100", url: SITE, reuseExistingServer: false },
  ],
});
