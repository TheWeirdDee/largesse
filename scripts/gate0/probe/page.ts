import { AlbedoModule } from "@creit.tech/stellar-wallets-kit/modules/albedo";
import { xBullModule } from "@creit.tech/stellar-wallets-kit/modules/xbull";
import { StellarWalletsKit } from "@creit.tech/stellar-wallets-kit/sdk";
import { Networks as KitNetworks } from "@creit.tech/stellar-wallets-kit/types";
import { bytesToHex, dollars, signCommitment } from "@largesse/core";
import { Keypair, Networks, StrKey } from "@stellar/stellar-sdk";

const FLICKS = 50;
const element = <T extends HTMLElement>(id: string, kind: new () => T): T => {
  const found = document.getElementById(id);
  if (!(found instanceof kind)) throw new Error(`Missing ${id}`);
  return found;
};
const post = async (path: string, body: object): Promise<Record<string, string>> => {
  const response = await fetch(path, { method: "POST", body: JSON.stringify(body) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
};
const connection = () => {
  const info: unknown = Reflect.get(navigator, "connection");
  if (typeof info !== "object" || info === null) return "unknown";
  return `${Reflect.get(info, "type") ?? "?"}/${Reflect.get(info, "effectiveType") ?? "?"}`;
};

async function speed(say: (line: string) => void) {
  const key = Keypair.random();
  const publicKey = bytesToHex(key.rawPublicKey());
  const channel = StrKey.encodeContract(crypto.getRandomValues(new Uint8Array(32)));
  const socket = new WebSocket(
    `${location.protocol === "http:" ? "ws" : "wss"}://${location.host}/ws`,
  );
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = () => reject(new Error("Can't connect"));
  });
  const samples: number[] = [];
  for (let seq = 1; seq <= FLICKS; seq++) {
    const started = performance.now();
    const cumulative = dollars(BigInt(seq));
    const signature = bytesToHex(signCommitment(key, Networks.TESTNET, channel, cumulative));
    const acknowledged = new Promise<void>((resolve, reject) => {
      socket.onmessage = ({ data }) => {
        const reply = JSON.parse(data);
        if (reply.seq === seq && reply.valid) resolve();
        else reject(new Error("Flick refused"));
      };
      socket.onclose = () => reject(new Error("Connection closed"));
    });
    socket.send(
      JSON.stringify({ seq, key: publicKey, channel, cumulative: String(cumulative), signature }),
    );
    await acknowledged;
    samples.push(Math.round((performance.now() - started) * 10) / 10);
    say(`${seq} of ${FLICKS}`);
  }
  socket.onclose = null;
  socket.close();
  const sorted = [...samples].sort((a, b) => a - b);
  const median = sorted[Math.ceil(FLICKS * 0.5) - 1];
  const p95 = sorted[Math.ceil(FLICKS * 0.95) - 1];
  await post("/result", {
    median,
    p95,
    samples,
    connection: connection(),
    agent: navigator.userAgent,
  });
  say(`Median ${median} ms, 95th percentile ${p95} ms. Saved.`);
}

async function wallet(say: (line: string) => void) {
  StellarWalletsKit.init({
    network: KitNetworks.TESTNET,
    modules: [new AlbedoModule(), new xBullModule()],
  });
  const { address } = await StellarWalletsKit.authModal();
  const name = StellarWalletsKit.selectedModule.productName;
  const commitmentKey = bytesToHex(Keypair.random().rawPublicKey());
  say(`${name}: ${address}`);
  for (let round = 0; round < 2; round++) {
    const { step, xdr } = await post("/wallet/prepare", { address, commitmentKey });
    if (!xdr) throw new Error("No transaction");
    say(step === "fund" ? "Sign to add the test dollar" : "Sign to open the budget");
    const { signedTxXdr } = await StellarWalletsKit.signTransaction(xdr, {
      networkPassphrase: Networks.TESTNET,
      address,
    });
    say("Sending");
    const sent = await post("/wallet/submit", { xdr: signedTxXdr, wallet: name });
    if (step === "open") {
      say(`Budget open. Channel ${sent.channel}\nTransaction ${sent.hash}\nSaved.`);
      return;
    }
  }
}

function wire(id: string, run: (say: (line: string) => void) => Promise<void>) {
  const button = element(id, HTMLButtonElement);
  const out = element(`${id}-out`, HTMLPreElement);
  button.addEventListener("click", async () => {
    button.disabled = true;
    try {
      await run((line) => {
        out.textContent = line;
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : JSON.stringify(error);
      out.textContent = `Didn't work: ${message}`;
      await post("/result", { failed: id, message, agent: navigator.userAgent }).catch(() => {
        out.textContent += " (and the result wasn't saved)";
      });
    } finally {
      button.disabled = false;
    }
  });
}

wire("speed", speed);
wire("wallet", wallet);
