import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dollars } from "@largesse/core";
import { Keypair } from "@stellar/stellar-sdk";
import { onTestFinished } from "vitest";
import { Hub } from "../src/hub.js";
import { Parties } from "../src/parties.js";
import { Places } from "../src/places.js";
import { Settler } from "../src/settler.js";
import { Store } from "../src/store.js";
import { CHANNEL_WASM, FakeChain, PASSPHRASE, TOKEN } from "./fake-chain.js";
import { Phone } from "./phone.js";

export { Phone } from "./phone.js";

export const CELEBRANT = Keypair.random().publicKey();
const noWait = () => new Promise((resolve) => setImmediate(resolve));

export function temporaryDatabase(): string {
  const folder = mkdtempSync(join(tmpdir(), "relay-"));
  onTestFinished(() => rmSync(folder, { recursive: true, force: true, maxRetries: 5 }));
  return join(folder, "relay.db");
}

/** The relay's rules and settlement over a fake network. Open it twice to act out a restart. */
export function open(path = temporaryDatabase(), chain = new FakeChain(), waits: number[] = []) {
  const store = new Store(path);
  const hub = new Hub();
  chain.holders.set(CELEBRANT, 0n);
  const settler: Settler = new Settler(
    store,
    chain,
    () => parties,
    (ms) => {
      waits.push(ms);
      return noWait();
    },
  );
  const network = { passphrase: PASSPHRASE, token: TOKEN, channelWasm: CHANNEL_WASM };
  const parties = new Parties(store, chain, hub, network, () => settler.kick(), noWait);
  const places = new Places(store, chain, PASSPHRASE, (code, guest) => parties.join(code, guest));
  let closed = false;
  const close = () => {
    if (!closed) store.close();
    closed = true;
  };
  onTestFinished(async () => {
    await settler.stop();
    close();
  });
  return { path, store, hub, chain, settler, parties, places, close };
}

export type Relay = ReturnType<typeof open>;

export const DETAILS = {
  name: "Mama turns 60",
  celebrantName: "Mama",
  celebrant: CELEBRANT,
  hostName: "Kemi",
  date: null,
};

let tokens = 0;
export const newParty = (relay: Relay) =>
  relay.parties.create(DETAILS, (++tokens).toString(16).padStart(64, "0"));

export async function newGuest(relay: Relay, code: string, deposit = dollars(100n)) {
  const phone = new Phone();
  const contract = relay.store.party(code)?.contract ?? "";
  phone.channel = relay.chain.addBudget(contract, phone.commitmentKey, deposit).channel;
  phone.id = await relay.parties.join(code, {
    channel: phone.channel,
    name: "Ada",
    place: null,
    openHash: null,
    signature: phone.sign(0n),
  });
  return phone;
}
