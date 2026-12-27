/**
 * How the party server holds up when a party is full, when strangers try to spoil it, and when it is
 * killed in the middle. It all happens on one computer with a pretend ledger, so it says nothing
 * about Stellar and nothing about the internet between a phone and the server.
 *
 *   pnpm --filter @largesse/relay crowd            prints the figures
 *   pnpm --filter @largesse/relay crowd --record   also writes them to docs/evidence/crowd.json
 */
import { type ChildProcess, fork } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { cpus, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { dollars } from "@largesse/core";
import type { ServerMessage, WireParty } from "@largesse/core/wire";
import { Keypair } from "@stellar/stellar-sdk";
import { WebSocket } from "ws";
import { ALLOWED } from "../src/limits.js";
import { MAX_GUESTS } from "../src/parties.js";
import { startRelay } from "../src/server.js";
import { CHANNEL_WASM, FakeChain, PASSPHRASE, TOKEN } from "./fake-chain.js";
import { Phone } from "./phone.js";

const ORIGIN = "https://app.test";
const HOST = "a".repeat(64);
// From the ranges set aside for examples.
const VENUE = "192.0.2.1";
const STRANGER = "198.51.100.1";
const CELEBRANT = "GCEZWKCA5VLDNRLN3RPRJMRZOX3Z6G5CHCGSNFHEYVXM3XOJMDS674JZ";

type Order =
  { do: "budget"; to: string; key: string; deposit: string } | { do: "usage" } | { do: "end" };
interface Usage {
  megabytes: number;
  cpuSeconds: number;
}

const ACK = Buffer.from('{"t":"ack');
const REFUSED = Buffer.from('{"t":"ref');

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const [, , role, path = ""] = process.argv;

/** The other process: the real server, with a ledger the test can put budgets on. */
async function serve() {
  const chain = new FakeChain();
  chain.holders.set(CELEBRANT, 0n);
  const relay = await startRelay({
    port: 0,
    databasePath: path,
    allowedOrigins: [ORIGIN],
    addressHeader: "x-real-ip",
    chain,
    network: {
      passphrase: PASSPHRASE,
      rpcUrl: "https://rpc.test",
      token: TOKEN,
      assetCode: "USD",
      assetIssuer: Keypair.random().publicKey(),
      channelWasm: CHANNEL_WASM,
      testCelebrant: CELEBRANT,
    },
  });
  process.on("message", (order: Order) => {
    if (order.do === "budget") {
      process.send?.(chain.addBudget(order.to, order.key, BigInt(order.deposit)).channel);
    } else {
      const { user, system } = process.cpuUsage();
      const megabytes = Math.round(process.memoryUsage().rss / 2 ** 20);
      process.send?.({ megabytes, cpuSeconds: (user + system) / 1e6 } satisfies Usage);
    }
  });
  process.send?.(relay.port);
}

async function start(database: string) {
  const child: ChildProcess = fork(fileURLToPath(import.meta.url), ["server", database], {
    execArgv: ["--import", "tsx"],
    stdio: ["ignore", "ignore", "inherit", "ipc"],
  });
  const [port] = await once(child, "message");
  let line: Promise<unknown> = Promise.resolve();
  const ask = <T>(order: Order): Promise<T> => {
    const answer = line.then(async () => {
      child.send(order);
      const [reply] = await once(child, "message");
      return reply;
    });
    line = answer;
    return answer;
  };
  const base = `http://127.0.0.1:${port}`;
  const post = async <T>(path: string, body: object, from = VENUE): Promise<T> => {
    for (;;) {
      const response = await fetch(base + path, {
        method: "POST",
        headers: { "x-real-ip": from },
        body: JSON.stringify(body),
      });
      const wait = response.headers.get("retry-after");
      if (wait === null) return JSON.parse(await response.text());
      await sleep(Number(wait) * 1000);
    }
  };
  const view = async (code: string): Promise<WireParty> =>
    JSON.parse(
      await (await fetch(`${base}/parties/${code}`, { headers: { "x-real-ip": VENUE } })).text(),
    );
  const knock = (code: string, from = VENUE) =>
    new WebSocket(`${base.replace("http", "ws")}/parties/${code}/live`, {
      origin: ORIGIN,
      headers: { "x-real-ip": from },
    });
  const kill = async () => {
    child.kill("SIGKILL");
    await once(child, "exit");
  };
  return { ask, post, view, knock, kill };
}
type Server = Awaited<ReturnType<typeof start>>;

/** A phone that keeps what hasn't been accepted, as the app does. */
class Guest extends Phone {
  readonly took: number[] = [];
  readonly waiting = new Map<string, { at: number; text: string }>();
  accepted = 0n;
  refused = 0;
  socket: WebSocket | null = null;

  async connect(server: Server, code: string) {
    const socket = server.knock(code);
    this.socket = socket;
    socket.on("error", () => socket.terminate());
    socket.on("message", (raw: Buffer) => {
      // Two hundred phones share this one process, so it only opens what is meant for them.
      if (!raw.subarray(0, 9).equals(ACK) && !raw.subarray(0, 9).equals(REFUSED)) return;
      const message: ServerMessage = JSON.parse(String(raw));
      if (message.t === "refused") this.refused++;
      if (message.t !== "ack") return;
      const sent = this.waiting.get(message.total);
      if (!sent) return;
      this.took.push(performance.now() - sent.at);
      this.waiting.delete(message.total);
      this.accepted = BigInt(message.total);
    });
    await once(socket, "open");
  }

  flick() {
    const flick = this.note(1);
    this.total = flick.total;
    const text = JSON.stringify({ t: "spray", ...flick, total: String(flick.total) });
    this.waiting.set(String(flick.total), { at: performance.now(), text });
    this.socket?.send(text);
  }
}

async function fill(server: Server, code: string, count: number): Promise<Guest[]> {
  const { contract } = await server.view(code);
  const guests: Guest[] = [];
  for (let i = 0; i < count; i++) {
    const guest = new Guest();
    const deposit = String(dollars(1000n));
    guest.channel = await server.ask<string>({
      do: "budget",
      to: contract,
      key: guest.commitmentKey,
      deposit,
    });
    const { channel } = guest;
    const body = { channel, name: `Guest ${i}`, place: "Lagos", openHash: null };
    const reply = await server.post<{ id: string }>(`/parties/${code}/guests`, {
      ...body,
      signature: guest.sign(0n),
    });
    guest.id = reply.id;
    await guest.connect(server, code);
    guests.push(guest);
  }
  return guests;
}

/** Everybody flicks a dollar every so often, each at their own moment. */
async function spray(guests: Guest[], seconds: number, every = 2) {
  await Promise.all(
    guests.map(async (guest) => {
      await sleep(Math.random() * every * 1000);
      for (let i = 0; i < seconds / every; i++) {
        guest.flick();
        await sleep(every * 1000);
      }
    }),
  );
  await until(() => guests.every(({ waiting }) => waiting.size === 0));
}

async function until(done: () => boolean, seconds = 30) {
  for (let i = 0; i < seconds * 20; i++) {
    if (done()) return;
    await sleep(50);
  }
  throw new Error("That took too long");
}

function answers(guests: Guest[]) {
  const all = guests.flatMap(({ took }) => took.splice(0)).sort((a, b) => a - b);
  const at = (part: number) => Math.round(all[Math.floor((all.length - 1) * part)] ?? 0);
  return { notes: all.length, median: at(0.5), p95: at(0.95), slowest: at(1) };
}

/** Every guest's total on the server is what their phone was told, to the cent. */
async function agree(server: Server, code: string, guests: Guest[]) {
  const { guests: listed } = await server.view(code);
  return guests.every((guest) => {
    const seen = listed.find(({ id }) => id === guest.id);
    return seen?.sprayed === String(guest.total) && guest.accepted === guest.total;
  });
}

const newParty = async (server: Server, token: string) =>
  (await server.post<{ code: string }>("/demo", { token })).code;

async function measure() {
  const folder = mkdtempSync(join(tmpdir(), "largesse-crowd-"));
  const database = join(folder, "relay.db");
  let server = await start(database);
  try {
    const code = await newParty(server, HOST);
    const guests = await fill(server, code, MAX_GUESTS);
    const hall = server.knock(code);
    let shown = 0;
    hall.on("message", (raw) => {
      if (String(raw).startsWith('{"t":"spray"')) shown++;
    });
    await once(hall, "open");

    const before = await server.ask<Usage>({ do: "usage" });
    const startedAt = performance.now();
    await spray(guests, 20);
    const lasted = (performance.now() - startedAt) / 1000;
    const after = await server.ask<Usage>({ do: "usage" });
    const quiet = answers(guests);
    await until(() => shown === quiet.notes);
    const full = {
      what: "A full party where everybody flicks every two seconds, behind one internet address",
      guests: guests.length,
      seconds: Math.round(lasted),
      notesPerSecond: Math.round(quiet.notes / lasted),
      milliseconds: quiet,
      refused: guests.reduce((sum, { refused }) => sum + refused, 0),
      hallSawEveryNote: shown === quiet.notes,
      totalsAgree: await agree(server, code, guests),
      serverCpuPercent: Math.round(((after.cpuSeconds - before.cpuSeconds) / lasted) * 100),
      serverMegabytes: after.megabytes,
    };
    console.log(full);

    // The MC shouts, and everybody flicks five notes at the same moment.
    const shoutedAt = performance.now();
    for (let i = 0; i < 5; i++) for (const guest of guests) guest.flick();
    await until(() => guests.every(({ waiting }) => waiting.size === 0));
    const tookSeconds = (performance.now() - shoutedAt) / 1000;
    const burst = answers(guests);
    const shout = {
      what: "The same party when everybody flicks five notes at the same moment",
      seconds: Math.round(tookSeconds * 10) / 10,
      notesPerSecond: Math.round(burst.notes / tookSeconds),
      milliseconds: burst,
      totalsAgree: await agree(server, code, guests),
    };
    console.log(shout);

    const spoiled = await spoil(server, code, guests);
    console.log(spoiled);

    // Killed without a word while notes are on their way.
    for (const guest of guests) for (let i = 0; i < 5; i++) guest.flick();
    await until(() => guests.some(({ waiting }) => waiting.size < 5));
    await server.kill();
    const acknowledged = new Map(guests.map(({ id, accepted }) => [id, accepted]));
    const unanswered = guests.reduce((sum, { waiting }) => sum + waiting.size, 0);
    server = await start(database);
    const kept = await server.view(code);
    const lost = kept.guests.filter(
      ({ id, sprayed }) => BigInt(sprayed) < (acknowledged.get(id) ?? 0n),
    );
    for (const guest of guests) {
      await guest.connect(server, code);
      for (const { text } of guest.waiting.values()) guest.socket?.send(text);
    }
    await until(() => guests.every(({ waiting }) => waiting.size === 0));
    const killed = {
      what: "The server is killed while notes are on their way, and the phones hand in the rest again",
      acknowledgedNotesLost: lost.length,
      notesWithoutAnAnswer: unanswered,
      totalsAgreeAfterwards: await agree(server, code, guests),
    };
    console.log(killed);

    const passed =
      full.totalsAgree &&
      full.hallSawEveryNote &&
      full.refused === 0 &&
      shout.totalsAgree &&
      spoiled.totalsAgree &&
      spoiled.slowHallCutOff &&
      killed.acknowledgedNotesLost === 0 &&
      killed.totalsAgreeAfterwards;
    if (!passed) throw new Error("Something didn't hold");
    if (process.argv.includes("--record")) {
      const file = new URL("../../../docs/evidence/crowd.json", import.meta.url);
      const machine = { processor: cpus()[0]?.model.trim(), node: process.version };
      const note = "Measured on one laptop over its own loopback, with a pretend ledger.";
      const record = {
        at: new Date().toISOString(),
        kind: "local",
        note,
        machine,
        full,
        shout,
        spoiled,
        killed,
      };
      writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`);
    }
  } finally {
    await server.kill();
    rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
  process.exit(0);
}

/** A second party goes on while strangers from one other address try everything at once. */
async function spoil(server: Server, big: string, bigGuests: Guest[]) {
  const code = await newParty(server, "b".repeat(64));
  const few = await fill(server, code, 10);
  await spray(few, 10, 0.5);
  const alone = answers(few);

  const { guests: listed } = await server.view(code);
  const target = listed[0]?.channel ?? "";
  const forged = JSON.stringify({
    t: "spray",
    channel: target,
    note: 1,
    total: String((few[0]?.total ?? 0n) + dollars(1n)),
    signature: "ab".repeat(64),
  });
  const wrongHost = JSON.stringify({ t: "host", token: "c".repeat(64) });
  const closes = new Map<string, number>();
  let busy = true;
  const pester = async (text: string) => {
    while (busy) {
      const socket = server.knock(code, STRANGER);
      const over = new Promise<string>((resolve) => {
        socket.once("close", (number) => resolve(String(number)));
        socket.once("unexpected-response", (_, response) => {
          resolve(`HTTP ${response.statusCode}`);
          socket.terminate();
        });
        socket.on("error", () => {});
      });
      socket.on("open", () => {
        const timer = setInterval(() => {
          if (socket.readyState !== WebSocket.OPEN) clearInterval(timer);
          else for (let i = 0; i < 20; i++) socket.send(text);
        }, 10);
      });
      const how = await over;
      closes.set(how, (closes.get(how) ?? 0) + 1);
      await sleep(20);
    }
  };
  const strangers = [
    ...Array.from({ length: 40 }, () => pester(forged)),
    ...Array.from({ length: 40 }, () => pester(wrongHost)),
    ...Array.from({ length: 20 }, () => pester("x".repeat(3000))),
  ];

  // A screen in the full party that has stopped reading, and so answers no beat either.
  const stuck = server.knock(big, STRANGER);
  await once(stuck, "open");
  stuck.pause();
  let isCutOff = false;
  stuck.on("close", () => {
    isCutOff = true;
  });

  const before = await server.ask<Usage>({ do: "usage" });
  const startedAt = performance.now();
  const crowd = spray(bigGuests, 20);
  await spray(few, 20, 0.5);
  const during = answers(few);
  await crowd;
  const lasted = (performance.now() - startedAt) / 1000;
  const after = await server.ask<Usage>({ do: "usage" });
  busy = false;
  await Promise.all(strangers);
  const full = answers(bigGuests);
  // Two beats without an answer, and a little more. Then it reads what was still on its way.
  await sleep(Math.max(0, startedAt + 35_000 - performance.now()));
  stuck.resume();
  await until(() => isCutOff, 5);
  return {
    what: "Ten guests spray while a hundred strangers at another address flood their party with forged notes, wrong tokens and oversized messages, and the full party goes on too",
    alone,
    during,
    fullPartyDuring: full,
    howStrangersWereTurnedAway: Object.fromEntries(closes),
    slowHallCutOff: isCutOff,
    totalsAgree: (await agree(server, code, few)) && (await agree(server, big, bigGuests)),
    serverCpuPercent: Math.round(((after.cpuSeconds - before.cpuSeconds) / lasted) * 100),
    serverMegabytes: after.megabytes,
    connectionsAllowed: ALLOWED.connection,
  };
}

if (role === "server") await serve();
else await measure();
