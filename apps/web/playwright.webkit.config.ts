import { defineConfig, devices } from "@playwright/test";

/**
 * Every page and the demo on a running site, in WebKit, the engine of Safari, as an iPhone 15. It is
 * still a program on a computer and not a phone. Nothing here asks the server for a new wallet.
 */
const { defaultBrowserType: _, ...iphone } = devices["iPhone 15"];

export default defineConfig({
  testDir: "e2e",
  testMatch: ["pages.e2e.ts", "party.e2e.ts"],
  grepInvert: /@wallet/,
  timeout: 300_000,
  expect: { timeout: 45_000 },
  workers: 1,
  reporter: [["list"]],
  outputDir: "test-results",
  use: {
    ...iphone,
    browserName: "webkit",
    baseURL: process.env.E2E_URL ?? "http://localhost:3000",
    screenshot: "only-on-failure",
  },
});
