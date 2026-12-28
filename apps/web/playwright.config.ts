import { defineConfig, devices } from "@playwright/test";

/**
 * Whole parties in real browsers, against a running site and a running party server on testnet.
 * Every test opens real budgets, so they aren't part of the checks that run on every change.
 */
const channel = process.env.E2E_CHANNEL;

export default defineConfig({
  testDir: "e2e",
  testMatch: "*.e2e.ts",
  globalSetup: "./e2e/leave-enough.ts",
  timeout: 240_000,
  expect: { timeout: 45_000 },
  workers: 1,
  reporter: [["list"]],
  outputDir: "test-results",
  use: {
    ...devices["Desktop Chrome"],
    viewport: { width: 1440, height: 900 },
    baseURL: process.env.E2E_URL ?? "http://localhost:3000",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    ...(channel ? { channel } : {}),
  },
});
