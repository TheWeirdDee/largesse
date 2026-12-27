/**
 * Works out where the time of a settlement goes, from the log of a party server.
 *
 *   tsx settle-times.ts < relay.log        one JSON line per event, as the server writes them
 */
import { writeFileSync } from "node:fs";
import { text } from "node:stream/consumers";

interface Line {
  at: string;
  event: string;
  code: string;
  guests: number;
  ledger: number;
  ms: { prepare: number; confirm: number; read: number };
}

const lines: Line[] = (await text(process.stdin))
  .split("\n")
  .filter((line) => line.startsWith("{"))
  .map((line) => JSON.parse(line));

const parties = [];
for (const { code, at } of lines.filter(({ event }) => event === "party ended")) {
  const mine = lines.filter((line) => line.code === code);
  const over = mine.find(({ event }) => event === "party finished");
  const batches = mine.filter(({ event, ms }) => event === "batch settled" && ms);
  if (!over || batches.length === 0) continue;
  const total = Date.parse(over.at) - Date.parse(at);
  const waiting = batches.reduce((sum, { ms }) => sum + ms.confirm, 0);
  parties.push({
    code,
    at,
    guests: batches.reduce((sum, { guests }) => sum + guests, 0),
    milliseconds: total,
    waitingForStellarPercent: Math.round((100 * waiting) / total),
    transactions: batches.map(({ guests, ledger, ms }) => ({ guests, ledger, ...ms })),
  });
}
parties.sort((a, b) => a.at.localeCompare(b.at));
const report = {
  at: new Date().toISOString(),
  what: "Testnet parties on the deployed server, timed by the server from the end of the party to the settled register. Preparing asks Stellar to simulate, confirming waits for the ledger to close, reading fetches every balance again",
  parties,
};
writeFileSync(
  new URL("../docs/evidence/settle-times.json", import.meta.url),
  `${JSON.stringify(report, null, 2)}\n`,
);
for (const { code, guests, milliseconds, waitingForStellarPercent } of parties) {
  console.log(code, guests, "guests", milliseconds, "ms", `${waitingForStellarPercent}% waiting`);
}
