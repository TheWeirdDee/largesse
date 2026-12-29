/**
 * Runs every test suite and writes how many passed to docs/evidence/tests.json, next to the speed
 * figures from the recorded parties. It stops at the first failure, so a number here means a pass.
 *
 * The "separate" suites belong in a clone whose site and server have accounts of their own, as
 * docs/deployment.md describes. Name them there, and the "deployed" ones here.
 *
 * The simulated browser tests need a fresh `pnpm build`, made without NEXT_PUBLIC_RELAY_URL.
 *
 *   E2E_URL=<site> E2E_RELAY_URL=<party server> tsx count-tests.ts [suite...]
 *
 * With names, such as "Web app", only those run. The others keep the count and the day of their last run.
 */
import { execSync } from "node:child_process";
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

/** Two runs that share a folder delete each other's files, so this one has its own. */
const output = join(tmpdir(), `largesse-browsers-${process.pid}`);

function browsers(files: string, config = "playwright.config.ts"): number {
  const { stats } = json<{ stats: { expected: number; unexpected: number } }>(
    run(
      `pnpm --silent --filter @largesse/web exec playwright test ${files} --config ${config} --output "${output}" --reporter=json`,
    ),
  );
  console.log(files || config, stats.expected);
  if (stats.unexpected > 0) throw new Error("A browser test failed");
  return stats.expected;
}

if (!process.env.E2E_URL) throw new Error("Set E2E_URL to the site the browsers should visit");
const probes = load<{ results: { pass: boolean }[] }>("probes");
if (!probes.results.every(({ pass }) => pass)) throw new Error("A probe failed");

/**
 * Where a suite ran. "code" and "simulated" stay on this computer with a pretend ledger, "deployed"
 * is the live site and server on testnet, and "separate" the same code with a server and accounts of
 * its own on testnet, so that long suites don't use up what the live one gives away in a day. None of
 * them is a real phone.
 */
const known = [
  {
    name: "Party contract",
    where: "code",
    count: () => cargo("party"),
    what: "Paying out in batches, skipping bad entries, and who may call what. One test runs the 18 example signatures below through the network's own check.",
  },
  {
    name: "Budget contract",
    where: "code",
    count: () => cargo("channel"),
    what: "The payment channel's own tests, from the Stellar repository it comes from.",
  },
  {
    name: "Party server",
    where: "code",
    count: () => vitest("@largesse/relay"),
    what: "Joining, spraying, settling, restarting halfway, and refusing what isn't allowed.",
  },
  {
    name: "Money and signatures",
    where: "code",
    count: () => vitest("@largesse/core"),
    what: "Amounts, signed totals, reading budgets from the ledger, and catching a party that was settled wrongly. 18 example signatures, one honest and 17 forged, get the same answer here and from the network's own check.",
  },
  {
    name: "Web app",
    where: "code",
    count: () => vitest("@largesse/web"),
    what: "Lost connections, notes sent twice, refused notes, browsers that can't save anything, the register download, and every link in the docs.",
  },
  {
    name: "Nights that go wrong",
    where: "simulated",
    count: () => browsers("", "playwright.simulated.config.ts"),
    what: "Refunds that bounce, payouts that can't land, lost connections, funding that is interrupted, passkeys that are refused, a server that claims too much, and long names on every size of screen. Swiping through the front page, and every page of the docs, are in here too.",
  },
  {
    name: "The demo, on a phone",
    where: "deployed",
    count: () => browsers("party --grep-invert @wallet"),
    what: "The demo party from the first tap to the register, notes that wait while the phone is offline, and a code nobody has.",
  },
  {
    name: "Parties that people pay for",
    where: "deployed",
    count: () => browsers("party passkeys --grep @wallet"),
    what: "One party whose guests bring wallets, and one where nobody ever had one: a guest and a celebrant with passkeys, down to moving the money out. The wallets and passkeys are made by software.",
  },
  {
    name: "Every page and the demo, as an iPhone",
    where: "deployed",
    count: () => browsers("", "playwright.webkit.config.ts"),
    what: "The pages and the demo once more in WebKit, the engine of Safari, pretending to be an iPhone 15. It isn't a real one.",
  },
  {
    name: "Whole parties in a browser",
    where: "separate",
    count: () => browsers("party recovery"),
    what: "A host, a hall and two guests with wallets on separate screens, the demo on a phone, and taking a budget back with nothing but the wallet, without the party server.",
  },
  {
    name: "Funding a budget",
    where: "separate",
    count: () => browsers("funding"),
    what: "A page closed while Stellar confirms, a server that's away, a budget that comes too late, an answer that gets lost, and a browser that can't save anything. Nobody pays twice.",
  },
  {
    name: "Setting up a wallet",
    where: "separate",
    count: () => browsers("onboarding"),
    what: "Guests and celebrants with a new, an unfinished or a ready account, on a desktop and on the size of a phone, and the link a host sends to the celebrant. A stand-in for the wallet signs with real keys.",
  },
  {
    name: "Passkeys instead of a wallet",
    where: "separate",
    count: () => browsers("passkeys"),
    what: "A guest and a celebrant who start with nothing, from the first tap to moving the money out, and a budget taken back on another device without the party server. The passkeys are made by software.",
  },
  {
    name: "Every page on every screen",
    where: "deployed",
    count: () => browsers("pages"),
    what: "Thirteen pages at nine sizes from a small phone to a projector, with nothing sticking out, and checked against the WCAG 2.2 AA rules a tool can test.",
  },
  {
    name: "Attempts to cheat",
    where: "deployed",
    count: () => probes.results.length,
    what: "Forged signatures, borrowed budgets, old totals, fake hosts and made-up addresses, with honest notes in between, sent to the deployed party server.",
  },
];

interface Suite {
  name: string;
  where: string;
  tests: number;
  what: string;
  /** The day it last ran and passed. */
  day: string;
}
const earlier = load<{ at: string; suites: (Omit<Suite, "day"> & { day?: string })[] }>("tests");
const wanted = process.argv.slice(2);
for (const name of wanted) {
  if (!known.some((suite) => suite.name === name)) throw new Error(`There is no suite "${name}"`);
}
const today = new Date().toISOString().slice(0, 10);
const suites: Suite[] = known.map(({ name, where, what, count }) => {
  const last = earlier.suites.find((suite) => suite.name === name);
  if (wanted.length === 0 || wanted.includes(name) || !last) {
    return { name, where, tests: count(), what, day: today };
  }
  return { name, where, tests: last.tests, what, day: last.day ?? earlier.at.slice(0, 10) };
});

interface Live {
  code: string;
  guests: number;
  notes: number;
  sprayedTogether: boolean;
  milliseconds: { accepted: { median: number; p95: number }; settle: number };
}
interface Settled {
  parties: {
    code: string;
    guests: number;
    milliseconds: number;
    waitingForStellarPercent: number;
  }[];
}
interface Web {
  pages: {
    path: string;
    firstPaint: number;
    largestPaint: number;
    scriptKB: number;
    totalKB: number;
  }[];
  clicks: { to: string; milliseconds: number }[];
  hall: { guests: number; width: number; height: number; perSecond: number };
}
const crowd = load<Live>("live/wallets-20");
const web = load<Web>("web-speed");
const settled = load<Settled>("settle-times").parties;
/** Every recorded party counts, or the slowest one would go missing. */
const others = readdirSync(new URL("docs/evidence/live", root))
  .map((name) => load<Live>(`live/${name.replace(".json", "")}`))
  .filter(({ code }) => !settled.some((party) => party.code === code));
const least = (values: number[]) => Math.min(...values);
const most = (values: number[]) => Math.max(...values);
const times = [
  ...settled.map(({ milliseconds }) => milliseconds),
  ...others.map(({ milliseconds }) => milliseconds.settle),
];
const sizes = [...settled, ...others].map(({ guests }) => guests);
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
    conditions: `${times.length} recorded parties of ${least(sizes)} to ${most(sizes)} guests on testnet, from the end of the party to the settled register. Too few to promise a time. In the ${settled.length} timed by the server, ${least(waits)} to ${most(waits)}% of it was waiting for Stellar to close a ledger, which happens every five seconds.`,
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

const clicks = web.clicks.map(({ milliseconds }) => milliseconds);
speed.push({
  what: "Another page opens",
  value: `${(least(clicks) / 1000).toFixed(1)} to ${seconds(most(clicks))}`,
  conditions: `${slowPhone} From the tap on the front page's menu to the title of ${clicks.length} other pages.`,
});

writeFileSync(
  new URL("docs/evidence/tests.json", root),
  `${JSON.stringify({ at: new Date().toISOString(), suites, speed }, null, 2)}\n`,
);
for (const { name, tests } of suites) console.log(name, tests);
