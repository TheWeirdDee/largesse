/**
 * Plays a whole demo party against a running relay, the way browsers do, then checks the outcome
 * against the ledger and not against what the relay says.
 *
 *   tsx live-party.ts <relay url> <origin> [guests] [--record <id>]
 */
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import {
  bytesToHex,
  dollars,
  formatDollars,
  type NoteValue,
  readBudgets,
  type ServerMessage,
  signCommitment,
  type WireParty,
} from "@largesse/core";
import { Keypair, rpc } from "@stellar/stellar-sdk";
import { WebSocket } from "ws";
import { percentile } from "./lib/report.js";

const [url, origin, count = "2"] = process.argv.slice(2);
if (!url || !origin) throw new Error("Usage: live-party.ts <relay url> <origin> [guests]");
const recordAt = process.argv.indexOf("--record");
const recordId = recordAt === -1 ? undefined : process.argv[recordAt + 1];
const hostToken = randomBytes(32).toString("hex");
const NOTES: NoteValue[] = [5, 20, 1, 5, 5, 1, 20, 1, 5, 1];

async function call<T>(path: string, body?: object, token?: string): Promise<T> {
  const response = await fetch(url + path, {
    method: body ? "POST" : "GET",
    headers: { origin: origin ?? "", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const reply = JSON.parse(await response.text());
  if (!response.ok) throw new Error(`${path}: ${reply.error}`);
  return reply;
}

const timed = async <T>(work: () => Promise<T>): Promise<[T, number]> => {
  const started = performance.now();
  const result = await work();
  return [result, Math.round(performance.now() - started)];
};

/** One device connected to the party. */
async function connect(code: string) {
  const socket = new WebSocket(`${url?.replace("http", "ws")}/parties/${code}/live`, {
    headers: { origin: origin ?? "" },
  });
  const listeners = new Set<(message: ServerMessage) => void>();
  socket.on("message", (raw) => {
    const message: ServerMessage = JSON.parse(String(raw));
    for (const listener of listeners) listener(message);
  });
  await new Promise((resolve, reject) => socket.once("open", resolve).once("error", reject));
  return {
    socket,
    until: (found: (message: ServerMessage) => boolean, ms = 180_000) =>
      new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("Waited too long")), ms);
        const listener = (message: ServerMessage) => {
          if (!found(message)) return;
          clearTimeout(timer);
          listeners.delete(listener);
          resolve();
        };
        listeners.add(listener);
      }),
  };
}

const network = await call<{ passphrase: string; rpcUrl: string; token: string }>("/network");
const [{ code }, startMs] = await timed(() =>
  call<{ code: string }>("/demo", { token: hostToken }),
);
console.log("party", code, `${startMs} ms`);

const hall = await connect(code);
const joinTimes: number[] = [];
const ackTimes: number[] = [];
const hallTimes: number[] = [];
const guests = await Promise.all(
  Array.from({ length: Number(count) }, async (_, i) => {
    const key = Keypair.random();
    const [budget, ms] = await timed(async () => {
      const opened = await call<{ channel: string; hash: string }>(`/parties/${code}/demo-budget`, {
        commitmentKey: bytesToHex(key.rawPublicKey()),
      });
      const sign = (total: bigint) =>
        bytesToHex(signCommitment(key, network.passphrase, opened.channel, total));
      const guest = { channel: opened.channel, name: `Guest ${i + 1}`, place: null };
      await call(`/parties/${code}/guests`, {
        ...guest,
        openHash: opened.hash,
        signature: sign(0n),
      });
      return { ...opened, sign };
    });
    joinTimes.push(ms);
    return { ...budget, phone: await connect(code), total: 0n, i };
  }),
);
console.log("joined", joinTimes.join(", "), "ms");

for (const guest of guests) {
  // The last guest of a bigger party never sprays, so a zero settlement is covered too.
  if (guests.length > 2 && guest.i === guests.length - 1) continue;
  for (const note of NOTES.slice(0, 10 - (guest.i % 3))) {
    const total = String(guest.total + dollars(BigInt(note)));
    const started = performance.now();
    const seen = hall.until((m) => m.t === "spray" && m.spray.total === total);
    const landed = seen.then(() => hallTimes.push(performance.now() - started));
    const accepted = guest.phone.until((m) => {
      if (m.t === "refused") throw new Error(`Refused: ${m.reason}`);
      return m.t === "ack" && m.total === total;
    });
    guest.phone.socket.send(
      JSON.stringify({
        t: "spray",
        channel: guest.channel,
        note,
        total,
        signature: guest.sign(BigInt(total)),
      }),
    );
    await accepted;
    ackTimes.push(performance.now() - started);
    await landed;
    guest.total = BigInt(total);
  }
}
const sprayed = guests.reduce((sum, { total }) => sum + total, 0n);
console.log("sprayed", formatDollars(sprayed), "ack median", percentile(ackTimes, 0.5).toFixed(1));

const over = hall.until(
  (m) => m.t === "party" && (m.party.status === "settled" || m.party.status === "partial"),
);
const [, settleMs] = await timed(async () => {
  await call(`/parties/${code}`, { do: "end" }, hostToken);
  await over;
});
const party = await call<WireParty>(`/parties/${code}`);
for (const { phone } of guests) phone.socket.close();
hall.socket.close();

const { budgets } = await readBudgets(
  new rpc.Server(network.rpcUrl),
  network.token,
  guests.map(({ channel }) => channel),
);
const checks = guests.map((guest) => {
  const onLedger = budgets.get(guest.channel);
  const shown = party.guests.find(({ channel }) => channel === guest.channel);
  return (
    onLedger?.withdrawn === guest.total &&
    onLedger.balance === 0n &&
    shown?.paid === String(guest.total)
  );
});
const pass =
  party.status === "settled" && party.settlement?.paid === String(sprayed) && checks.every(Boolean);

const result = {
  id: recordId ?? "unrecorded",
  at: new Date().toISOString(),
  relay: url,
  pass,
  code,
  status: party.status,
  guests: guests.length,
  notes: ackTimes.length,
  sprayed: sprayed.toString(),
  paid: party.settlement?.paid,
  contract: party.contract,
  transactions: party.settlement?.hashes,
  budgetTransactions: party.guests.map(({ openHash }) => openHash),
  milliseconds: {
    start: startMs,
    join: joinTimes,
    accepted: { median: percentile(ackTimes, 0.5), p95: percentile(ackTimes, 0.95) },
    hall: { median: percentile(hallTimes, 0.5), p95: percentile(hallTimes, 0.95) },
    settle: settleMs,
  },
};
console.log(JSON.stringify(result, null, 2));
if (recordId) {
  const folder = new URL("../docs/evidence/live/", import.meta.url);
  mkdirSync(folder, { recursive: true });
  writeFileSync(new URL(`${recordId}.json`, folder), `${JSON.stringify(result, null, 2)}\n`);
}
process.exitCode = pass ? 0 : 1;
