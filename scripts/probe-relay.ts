/**
 * Tries to cheat a running party server, over the same connections a browser uses. Every line has
 * to be refused, and the party has to settle for exactly what was honestly sprayed.
 *
 *   tsx probe-relay.ts <relay url> <origin> [--record]
 */
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import {
  bytesToHex,
  dollars,
  type NetworkReply,
  type NoteValue,
  type Refusal,
  signCommitment,
  type WireParty,
} from "@largesse/core";
import { Keypair } from "@stellar/stellar-sdk";
import { WebSocket } from "ws";
import { cheatWithPasskeys } from "./lib/cheat-passkeys.js";
import { publicHex, RelayClient } from "./lib/relay.js";

const [url, origin, record] = process.argv.slice(2);
if (!url || !origin) throw new Error("Usage: probe-relay.ts <relay url> <origin> [--record]");

const relay = new RelayClient(url, origin);
const results: { what: string; pass: boolean; got: string }[] = [];
const expect = (what: string, got: string, wanted: string) => {
  results.push({ what, pass: got === wanted, got });
  console.log(got === wanted ? "ok  " : "FAIL", what, `(${got})`);
};
const failure = (work: Promise<unknown>) =>
  work.then(
    () => "accepted",
    (error: Error) => error.message.split(": ").at(-1) ?? "failed",
  );

const network = await relay.call<NetworkReply>("/network");
const hostToken = randomBytes(32).toString("hex");
const { code } = await relay.call<{ code: string }>("/demo", { token: hostToken });
const { code: otherCode } = await relay.call<{ code: string }>("/demo", {
  token: randomBytes(32).toString("hex"),
});

async function guest(name: string) {
  const key = Keypair.random();
  const { channel, hash } = await relay.call<{ channel: string; hash: string }>(
    `/parties/${code}/demo-budget`,
    { commitmentKey: publicHex(key) },
  );
  const sign = (total: bigint, by = key, forChannel = channel) =>
    bytesToHex(signCommitment(by, network.passphrase, forChannel, total));
  return { name, channel, hash, sign };
}
const ada = await guest("Ada");
const bola = await guest("Bola");
const seat = (who: typeof ada, change: object = {}) => ({
  channel: who.channel,
  name: who.name,
  place: null,
  openHash: who.hash,
  signature: who.sign(0n),
  ...change,
});
const join = (who: typeof ada, change?: object, at = code) =>
  relay.call<{ id: string }>(`/parties/${at}/guests`, seat(who, change));

expect(
  "Join with someone else's budget",
  await failure(join(ada, { signature: ada.sign(0n, Keypair.random()) })),
  "signature",
);
expect("Take a budget to a different party", await failure(join(ada, {}, otherCode)), "budget");
expect(
  "Join with a contract that isn't a budget",
  await failure(join(ada, { channel: network.token })),
  "budget",
);
const { id } = await join(ada);
await join(bola);
expect("Joining twice gives the same seat", (await join(ada)).id === id ? "same" : "new", "same");

const tab = await relay.connect(code);
/** Sends one note and says how the server answered. */
async function flick(note: NoteValue | 50, total: bigint, signature: string, who = ada) {
  let answer: "ack" | Refusal = "ack";
  const heard = tab.until((m) => {
    if (m.t !== "ack" && m.t !== "refused") return false;
    if (m.t === "refused") answer = m.reason;
    return m.channel === who.channel && m.total === String(total);
  }, 10_000);
  tab.socket.send(
    JSON.stringify({ t: "spray", channel: who.channel, note, total: String(total), signature }),
  );
  await heard;
  return answer;
}

const five = dollars(5n);
expect("An honest $5 note", await flick(5, five, ada.sign(five)), "ack");
expect("The same note again counts once", await flick(5, five, ada.sign(five)), "ack");
expect(
  "Claim $20 with a signature for $10",
  await flick(20, dollars(25n), ada.sign(dollars(10n))),
  "signature",
);
expect(
  "Sign with a different key",
  await flick(5, dollars(10n), ada.sign(dollars(10n), Keypair.random())),
  "signature",
);
expect(
  "Reuse one guest's signature for another",
  await flick(5, five, ada.sign(five), bola),
  "signature",
);
expect("Skip ahead", await flick(5, dollars(50n), ada.sign(dollars(50n))), "base");
expect("Go back to a smaller total", await flick(1, dollars(4n), ada.sign(dollars(4n))), "base");
expect(
  "Spray from a budget nobody opened",
  await flick(5, five, ada.sign(five), { ...ada, channel: network.token }),
  "unknown",
);
const hundred = dollars(105n);
expect("Another honest $100 note", await flick(100, hundred, ada.sign(hundred)), "ack");
const over = dollars(205n);
expect("Spray more than the budget holds", await flick(100, over, ada.sign(over)), "budget");

const host = (body: object, token?: string) => failure(relay.call(`/parties/${code}`, body, token));
expect("End the party without the host's key", await host({ do: "end" }), "host");
expect(
  "End the party with a made-up key",
  await host({ do: "end" }, randomBytes(32).toString("hex")),
  "host",
);
expect(
  "End somebody else's party with my own host key",
  await failure(relay.call(`/parties/${otherCode}`, { do: "end" }, hostToken)),
  "host",
);
expect(
  "Read every guest's signature without the host's key",
  await failure(relay.call(`/parties/${code}/totals`)),
  "host",
);
expect(
  "Hide a guest without the host's key",
  await failure(relay.call(`/parties/${code}/guests/${id}`, { hidden: true })),
  "host",
);
expect("Pause as the host", await host({ do: "pause" }, hostToken), "accepted");
const more = dollars(110n);
expect("Spray while paused", await flick(5, more, ada.sign(more)), "paused");
expect("Carry on as the host", await host({ do: "resume" }, hostToken), "accepted");

const stranger = await new Promise<string>((resolve) => {
  const socket = new WebSocket(`${url.replace("http", "ws")}/parties/${code}/live`, {
    headers: { origin: "https://example.com" },
  });
  socket.once("open", () => resolve("accepted"));
  socket.once("error", () => resolve("refused"));
});
expect("Connect from another website", stranger, "refused");

/** Says the same thing over a new connection until the server hangs up, and how it hung up. */
async function hangsUp(text: string, times: number): Promise<string> {
  const { socket } = await relay.connect(code);
  return new Promise((resolve) => {
    const patience = setTimeout(() => resolve("still open"), 15_000);
    socket.once("close", (reason) => {
      clearTimeout(patience);
      resolve(String(reason));
    });
    for (let i = 0; i < times; i++) socket.send(text);
  });
}
const forged = { t: "spray", channel: ada.channel, note: 5, total: String(more) };
const notHers = ada.sign(more, Keypair.random());
expect(
  "Keep sending forged notes",
  await hangsUp(JSON.stringify({ ...forged, signature: notHers }), 10),
  "1008",
);
expect("Send nonsense over the live line", await hangsUp("{", 1), "1008");
expect("Send an oversized message", await hangsUp("x".repeat(4096), 1), "1009");
expect("An honest note right after all that", await flick(5, more, ada.sign(more)), "ack");

const big = await fetch(`${url}/parties`, { method: "POST", body: "x".repeat(6000) });
expect("Send an oversized request", String(big.status), "413");

const settled = tab.until((m) => m.t === "party" && m.party.status === "settled");
expect("End the party as the host", await host({ do: "end" }, hostToken), "accepted");
const late = dollars(115n);
expect("Spray after the end", await flick(5, late, ada.sign(late)), "over");
await settled;
const { settlement } = await relay.call<WireParty>(`/parties/${code}`);
expect("The celebrant gets exactly what was sprayed", settlement?.received ?? "", String(more));
expect("End a settled party again", await host({ do: "end" }, hostToken), "accepted");
const again = await relay.call<WireParty>(`/parties/${code}`);
expect(
  "Nothing is paid for that",
  JSON.stringify(again.settlement) === JSON.stringify(settlement) ? "same" : "different",
  "same",
);
tab.socket.close();
await cheatWithPasskeys(relay, network, otherCode, expect);

/** Enough to outrun the refill of 8 a second, on a slow connection too. */
const TOGETHER = 60;
/** Asks for something cheap, each time under another made-up address. Stops at the first no. */
async function hideBehindHeaders() {
  const MOST = 1200;
  let asked = 0;
  while (asked < MOST) {
    const replies = await Promise.all(
      Array.from({ length: TOGETHER }, () => {
        const address = [...randomBytes(4)].join(".");
        return fetch(`${url}/network`, {
          headers: {
            "x-real-ip": address,
            "x-forwarded-for": address,
            forwarded: `for=${address}`,
            "true-client-ip": address,
            "cf-connecting-ip": address,
            "x-envoy-external-address": address,
          },
        });
      }),
    );
    asked += replies.length;
    const refused = replies.find(({ status }) => status === 429);
    if (refused) return { asked, wait: Number(refused.headers.get("retry-after")) };
  }
  return { asked, wait: null };
}
const { asked, wait } = await hideBehindHeaders();
expect("Hide from the limits behind made-up addresses", wait === null ? "never" : "429", "429");
expect("Being told when to come back", wait !== null && wait > 0 ? "yes" : "no", "yes");
await new Promise((resolve) => setTimeout(resolve, ((wait ?? 0) + 5) * 1000));
expect("Coming back then", String((await fetch(`${url}/network`)).status), "200");

const failed = results.filter(({ pass }) => !pass).length;
console.log(`${results.length - failed} of ${results.length} as expected`);
if (record === "--record") {
  const report = {
    at: new Date().toISOString(),
    relay: url,
    code,
    transactions: settlement?.hashes,
    limitReachedAfter: `${asked} requests, ${TOGETHER} at a time`,
    results,
  };
  writeFileSync(
    new URL("../docs/evidence/probes.json", import.meta.url),
    `${JSON.stringify(report, null, 2)}\n`,
  );
}
process.exitCode = failed === 0 ? 0 : 1;
