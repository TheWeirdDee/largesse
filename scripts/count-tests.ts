/**
 * Runs every test suite and writes how many passed to docs/evidence/tests.json, next to the speed
 * figures from the recorded parties. It stops at the first failure, so a number here means a pass.
 *
 *   E2E_URL=<site> E2E_RELAY_URL=<party server> tsx count-tests.ts
 */
import { execSync } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = new URL("../", import.meta.url);
const run = (command: string) =>
  execSync(command, {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
    maxBuffer: 64 * 1024 * 1024,
  });
const load = <T>(name: string): T =>
  JSON.parse(readFileSync(new URL(`docs/evidence/${name}.json`, root), "utf8"));
/** Test runners print other lines around their JSON. */
const json = <T>(output: string): T => JSON.parse(output.slice(output.search(/^\{/m)));

function vitest(name: string): number {
  const report = join(tmpdir(), `largesse-${process.pid}.json`);
  run(`pnpm --silent --filter ${name} exec vitest run --reporter=json --outputFile="${report}"`);
  const { numPassedTests, success }: { numPassedTests: number; success: boolean } = JSON.parse(
    readFileSync(report, "utf8"),
  );
  rmSync(report);
  if (!success) throw new Error(`${name} has failing tests`);
  return numPassedTests;
}

function cargo(name: string): number {
  const words = run(`cargo test --locked --package ${name}`).split(/\s/);
  const counted = (outcome: string) => Number(words[words.indexOf(outcome) - 1]);
  if (counted("failed;") !== 0) throw new Error(`${name} has failing tests`);
  return counted("passed;");
}

function browsers(files: string): number {
  const { stats } = json<{ stats: { expected: number; unexpected: number } }>(
    run(`pnpm --silent --filter @largesse/web exec playwright test ${files} --reporter=json`),
  );
  if (stats.unexpected > 0) throw new Error("A browser test failed");
  return stats.expected;
}

if (!process.env.E2E_URL) throw new Error("Set E2E_URL to the site the browsers should visit");
const probes = load<{ results: { pass: boolean }[] }>("probes");
if (!probes.results.every(({ pass }) => pass)) throw new Error("A probe failed");

const suites = [
  {
    name: "Party contract",
    tests: cargo("party"),
    what: "Paying out in batches, skipping bad entries, and who may call what.",
  },
  {
    name: "Budget contract",
    tests: cargo("channel"),
    what: "The payment channel's own tests, from the Stellar repository it comes from.",
  },
  {
    name: "Party server",
    tests: vitest("@largesse/relay"),
    what: "Joining, spraying, settling, restarting halfway, and refusing what isn't allowed.",
  },
  {
    name: "Money and signatures",
    tests: vitest("@largesse/core"),
    what: "Amounts, signed totals and reading budgets from the ledger.",
  },
  {
    name: "Web app",
    tests: vitest("@largesse/web"),
    what: "Lost connections, notes sent twice, refused notes, browsers that can't save anything, and the register download.",
  },
  {
    name: "Whole parties in a browser",
    tests: browsers("party recovery"),
    what: "A host, a hall and two guests with wallets on separate screens, the demo on a phone, and taking a budget back without the party server. Run on the deployed site.",
  },
  {
    name: "Every page on every screen",
    tests: browsers("pages"),
    what: "Eight pages at nine sizes from a small phone to a projector, with nothing sticking out, and checked against the WCAG 2.2 AA rules a tool can test.",
  },
  {
    name: "Attempts to cheat",
    tests: probes.results.length,
    what: "Forged signatures, borrowed budgets, old totals, fake hosts and made-up addresses, with honest notes in between, sent to the deployed party server.",
  },
];

interface Live {
  guests: number;
  notes: number;
  sprayedTogether: boolean;
  milliseconds: { accepted: { median: number; p95: number } };
}
interface Settled {
  parties: { guests: number; milliseconds: number; waitingForStellarPercent: number }[];
}
interface Web {
  pages: {
    path: string;
    firstPaint: number;
    largestPaint: number;
    scriptKB: number;
    totalKB: number;
  }[];
  hall: { guests: number; width: number; height: number; perSecond: number };
}
const crowd = load<Live>("live/wallets-20");
const web = load<Web>("web-speed");
const settled = load<Settled>("settle-times").parties;
const least = (values: number[]) => Math.min(...values);
const most = (values: number[]) => Math.max(...values);
const times = settled.map(({ milliseconds }) => milliseconds);
const sizes = settled.map(({ guests }) => guests);
const waits = settled.map(({ waitingForStellarPercent }) => waitingForStellarPercent);
const ms = (value: number) => `${Math.round(value)} ms`;
const seconds = (value: number) => `${(value / 1000).toFixed(1)} s`;
const slowPhone =
  "A 2019 laptop slowed to half speed, on a 1.6 Mbps connection with a 150 ms delay.";
const page = (path: string) => {
  const found = web.pages.find((one) => one.path === path);
  if (!found) throw new Error(`${path} wasn't measured`);
  return found;
};

const speed = [
  {
    what: "A note is accepted",
    value: ms(crowd.milliseconds.accepted.median),
    conditions: `Median of ${crowd.notes} notes from ${crowd.guests} guests spraying together. 95 in 100 took under ${ms(crowd.milliseconds.accepted.p95)}. Sent from one laptop over the internet to the server in Amsterdam.`,
  },
  {
    what: "A party settles",
    value: `${(least(times) / 1000).toFixed(1)} to ${seconds(most(times))}`,
    conditions: `${settled.length} parties of ${least(sizes)} to ${most(sizes)} guests on testnet, from the end of the party to the settled register. ${least(waits)} to ${most(waits)}% of it was waiting for Stellar to close a ledger, which happens every five seconds.`,
  },
  {
    what: "The hall screen keeps up",
    value: `${web.hall.perSecond} fps`,
    conditions: `${web.hall.guests} guests spraying together, on a ${web.hall.width} by ${web.hall.height} screen.`,
  },
  {
    what: "The front page shows",
    value: seconds(page("/").firstPaint),
    conditions: `${slowPhone} The biggest part was there after ${seconds(page("/").largestPaint)}. ${page("/").totalKB} KB in all, ${page("/").scriptKB} KB of it code.`,
  },
  {
    what: "The guest page shows",
    value: seconds(page("/p").firstPaint),
    conditions: `${slowPhone} The biggest part was there after ${seconds(page("/p").largestPaint)}. ${page("/p").totalKB} KB in all, ${page("/p").scriptKB} KB of it code.`,
  },
];

writeFileSync(
  new URL("docs/evidence/tests.json", root),
  `${JSON.stringify({ at: new Date().toISOString(), suites, speed }, null, 2)}\n`,
);
for (const { name, tests } of suites) console.log(name, tests);
