import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { type Browser, expect, type Page, test } from "@playwright/test";

/**
 * Measures the running site. With E2E_RECORD set, the numbers go to docs/evidence/web-speed.json.
 * The phone is this computer at half speed, on a 1.6 Mbps connection with a 150 ms delay.
 */
const RELAY = process.env.E2E_RELAY_URL ?? "http://localhost:8787";
/** "/p" stands for the invitation to a real party, opened for this test. */
const PAGES = ["/", "/p", "/demo", "/how"];

interface PageSpeed {
  path: string;
  /** Milliseconds until the first words or pictures were painted. Median of three visits. */
  firstPaint: number;
  /** Milliseconds until the biggest thing on the screen was painted. Median of three visits. */
  largestPaint: number;
  layoutShift: number;
  scriptKB: number;
  totalKB: number;
}

const record: { at: string; site: string; pages: PageSpeed[]; hall: object | null } = {
  at: new Date().toISOString(),
  site: process.env.E2E_URL ?? "http://localhost:3000",
  pages: [],
  hall: null,
};

const median = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1] ?? 0;

/** One visit by somebody who has never been here. */
async function visit(browser: Browser, path: string) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  const session = await context.newCDPSession(page);
  await session.send("Network.enable");
  await session.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  });
  await session.send("Emulation.setCPUThrottlingRate", { rate: 2 });
  const scripts = new Set<string>();
  let script = 0;
  let total = 0;
  session.on("Network.responseReceived", ({ requestId, type }) => {
    if (type === "Script") scripts.add(requestId);
  });
  session.on("Network.loadingFinished", ({ requestId, encodedDataLength }) => {
    total += encodedDataLength;
    if (scripts.has(requestId)) script += encodedDataLength;
  });
  await page.goto(path, { waitUntil: "load" });
  const seen = await page.evaluate(
    () =>
      new Promise<{ first: number; paint: number; shift: number }>((resolve) => {
        const first = performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 0;
        let paint = 0;
        let shift = 0;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) paint = entry.startTime;
        }).observe({ type: "largest-contentful-paint", buffered: true });
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            if ("value" in entry && "hadRecentInput" in entry && !entry.hadRecentInput) {
              shift += Number(entry.value);
            }
          }
        }).observe({ type: "layout-shift", buffered: true });
        setTimeout(() => resolve({ first, paint, shift }), 3000);
      }),
  );
  await context.close();
  return { ...seen, script, total };
}

async function openParty(origin: string): Promise<string> {
  const response = await fetch(`${RELAY}/demo`, {
    method: "POST",
    headers: { origin },
    body: JSON.stringify({ token: randomBytes(32).toString("hex") }),
  });
  const { code } = JSON.parse(await response.text());
  return code;
}

/** A browser that has just started spends seconds finding this computer's own fonts. */
test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  await page.goto("/credits");
  await page.close();
});

for (const path of PAGES) {
  test(`${path} on a slow phone`, async ({ browser, baseURL }) => {
    const address = path === "/p" ? `/p/${await openParty(baseURL ?? "")}` : path;
    const visits = [];
    for (let i = 0; i < 3; i++) visits.push(await visit(browser, address));
    const page: PageSpeed = {
      path,
      firstPaint: Math.round(median(visits.map(({ first }) => first))),
      largestPaint: Math.round(median(visits.map(({ paint }) => paint))),
      layoutShift: Number(Math.max(...visits.map(({ shift }) => shift)).toFixed(3)),
      scriptKB: Math.round(median(visits.map(({ script }) => script)) / 1024),
      totalKB: Math.round(median(visits.map(({ total }) => total)) / 1024),
    };
    console.log(JSON.stringify(page));
    record.pages.push(page);
    expect(page.layoutShift).toBeLessThan(0.1);
  });
}

/** Counts the frames a hall screen draws while twelve guests spray at the same time. */
test("the hall screen with twelve guests spraying", async ({ browser, baseURL }) => {
  const party = spawn(
    process.execPath,
    ["--import", "tsx", "live-party.ts", RELAY, baseURL ?? "", "--guests", "12", "--together"],
    { cwd: "../../scripts", env: { ...process.env, FORCE_COLOR: "0" } },
  );
  let said = "";
  party.stdout.on("data", (chunk) => {
    said += String(chunk);
  });
  await expect.poll(() => /party (\w{6})/.exec(said)?.[1], { timeout: 60_000 }).toBeTruthy();
  const code = /party (\w{6})/.exec(said)?.[1];
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const hall = await context.newPage();
  await hall.goto(`/hall/${code}`);
  await expect.poll(() => said, { timeout: 120_000 }).toContain("joined 12");
  const frames = await framesFor(hall, 5000);
  const finished = new Promise((resolve) => party.once("exit", resolve));
  expect(await finished).toBe(0);
  const slowest = Number(
    (frames.sort((a, b) => a - b)[Math.floor(frames.length * 0.95)] ?? 0).toFixed(1),
  );
  const perSecond = Math.round((frames.length / frames.reduce((sum, ms) => sum + ms, 0)) * 1000);
  record.hall = { guests: 12, width: 1920, height: 1080, perSecond, slowestFrameMs: slowest };
  console.log(JSON.stringify(record.hall));
});

const framesFor = (page: Page, ms: number) =>
  page.evaluate(
    (length) =>
      new Promise<number[]>((resolve) => {
        const gaps: number[] = [];
        const started = performance.now();
        let last = started;
        const tick = (now: number) => {
          gaps.push(now - last);
          last = now;
          if (now - started < length) requestAnimationFrame(tick);
          else resolve(gaps.slice(1));
        };
        requestAnimationFrame(tick);
      }),
    ms,
  );

test.afterAll(() => {
  if (!process.env.E2E_RECORD) return;
  writeFileSync("../../docs/evidence/web-speed.json", `${JSON.stringify(record, null, 2)}\n`);
});
