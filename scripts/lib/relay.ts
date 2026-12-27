/** Talks to a running party server the way a browser does. */
import { randomBytes } from "node:crypto";
import {
  type AccountReply,
  bytesToHex,
  contractAddress,
  dollars,
  type NetworkReply,
  openBudget,
  type ServerMessage,
  WAIT_LEDGERS,
} from "@largesse/core";
import { Asset, Keypair, Operation } from "@stellar/stellar-sdk";
import { WebSocket } from "ws";
import { findAccount, submitClassic, submitContract } from "./stellar.js";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface Tab {
  socket: WebSocket;
  until: (found: (message: ServerMessage) => boolean, ms?: number) => Promise<void>;
}

export class RelayClient {
  constructor(
    readonly url: string,
    private readonly origin: string,
  ) {}

  async call<T>(path: string, body?: object, token?: string): Promise<T> {
    const response = await fetch(this.url + path, {
      method: body ? "POST" : "GET",
      headers: { origin: this.origin, ...(token ? { authorization: `Bearer ${token}` } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const reply = JSON.parse(await response.text());
    if (!response.ok) throw new Error(`${path}: ${reply.error}`);
    return reply;
  }

  /** One device connected to the party. */
  async connect(code: string): Promise<Tab> {
    const socket = new WebSocket(`${this.url.replace("http", "ws")}/parties/${code}/live`, {
      headers: { origin: this.origin },
    });
    const listeners = new Set<(message: ServerMessage) => void>();
    socket.on("message", (raw) => {
      const message: ServerMessage = JSON.parse(String(raw));
      for (const listener of listeners) listener(message);
    });
    await new Promise((resolve, reject) => socket.once("open", resolve).once("error", reject));
    return {
      socket,
      until: (found, ms = 180_000) =>
        new Promise((resolve, reject) => {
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

  /** Waits for the server to stop answering and then come back. */
  async throughRestart(ms = 300_000) {
    const deadline = Date.now() + ms;
    let wentAway = false;
    while (Date.now() < deadline) {
      const up = await fetch(`${this.url}/health`, { signal: AbortSignal.timeout(4000) })
        .then(({ ok }) => ok)
        .catch(() => false);
      if (up && wentAway) return;
      if (!up) wentAway = true;
      await sleep(250);
    }
    throw new Error("The server never restarted");
  }
}

/** A new account that can hold the dollar, and has none yet. */
export async function newWallet(relay: RelayClient, network: NetworkReply): Promise<Keypair> {
  const wallet = Keypair.random();
  await relay.call<AccountReply>(`/accounts/${wallet.publicKey()}/dollars`, {});
  await holdDollar(network, wallet);
  return wallet;
}

/** A new wallet that asks for test dollars and pays for its own budget, like any real guest. */
export async function ownBudget(
  relay: RelayClient,
  network: NetworkReply,
  party: string,
  commitmentKey: string,
  deposit: bigint,
): Promise<{ channel: string; hash: string; wallet: Keypair }> {
  const wallet = await newWallet(relay, network);
  const address = wallet.publicKey();
  const { dollars: held } = await relay.call<AccountReply>(`/accounts/${address}/dollars`, {});
  if (BigInt(held ?? 0) < deposit) throw new Error("The wallet didn't get its dollars");
  const salt = randomBytes(32);
  const { hash } = await submitContract(
    wallet,
    openBudget(
      {
        token: network.token,
        funder: address,
        commitmentKey,
        to: party,
        deposit,
        waitLedgers: WAIT_LEDGERS,
      },
      network.channelWasm,
      salt,
    ),
  );
  return { channel: contractAddress(network.passphrase, address, salt), hash, wallet };
}

/** The wallet gives its dollars back and stops holding them, so a refund to it bounces. */
export async function dropDollar(network: NetworkReply, wallet: Keypair): Promise<void> {
  const asset = new Asset(network.assetCode, network.assetIssuer);
  const account = await findAccount(wallet.publicKey());
  const line = account?.balances.find(
    (one) => "asset_issuer" in one && one.asset_issuer === network.assetIssuer,
  );
  if (!line) throw new Error("The wallet doesn't hold the dollar");
  const { balance: amount } = line;
  await submitClassic(wallet, [
    ...(Number(amount) > 0
      ? [Operation.payment({ destination: network.assetIssuer, asset, amount })]
      : []),
    Operation.changeTrust({ asset, limit: "0" }),
  ]);
}

export async function holdDollar(network: NetworkReply, wallet: Keypair): Promise<void> {
  const asset = new Asset(network.assetCode, network.assetIssuer);
  await submitClassic(wallet, [Operation.changeTrust({ asset })]);
}

export const publicHex = (key: Keypair) => bytesToHex(key.rawPublicKey());
export const DEPOSIT = dollars(100n);
