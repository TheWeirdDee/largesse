import { createServer } from "node:http";
import { getRequestListener } from "@hono/node-server";
import type { NetworkReply } from "@largesse/core/wire";
import { WebSocketServer } from "ws";
import type { Chain } from "./chain.js";
import { Demo } from "./demo.js";
import { messageOf } from "./errors.js";
import { createHttp } from "./http.js";
import { Hub } from "./hub.js";
import { checkOrigin, Live } from "./live.js";
import { log } from "./log.js";
import { Parties } from "./parties.js";
import { Settler } from "./settler.js";
import { Store } from "./store.js";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DEMO_IDLE = 30 * MINUTE;
/** A party nobody ends settles itself after this long without a note. */
const PARTY_IDLE = 72 * HOUR;
const KEEP_TRYING = 7 * 24 * HOUR;
const SWEEP = 5 * MINUTE;
const LIVE_PATH = /^\/parties\/([0-9A-Z]{6})\/live$/;

export interface RelayOptions {
  port: number;
  databasePath: string;
  allowedOrigins: string[];
  network: NetworkReply;
  chain: Chain;
}

/** Puts the relay together and starts it. */
export async function startRelay(options: RelayOptions) {
  const { chain, network, allowedOrigins } = options;
  const store = new Store(options.databasePath);
  const hub = new Hub();
  const settler: Settler = new Settler(store, chain, () => parties);
  const parties = new Parties(store, chain, hub, network, () => settler.kick());
  const demo = new Demo(store, chain, parties, network.testCelebrant);
  const live = new Live(store, parties, hub);
  const app = createHttp({ store, chain, parties, demo, hub, network, allowedOrigins });

  const server = createServer(getRequestListener(app.fetch));
  await new Promise<void>((resolve) => server.listen(options.port, resolve));
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 2048 });
  server.on("upgrade", (request, socket, head) => {
    const code = LIVE_PATH.exec(request.url ?? "")?.[1];
    try {
      checkOrigin(request, allowedOrigins);
      if (!code) throw new Error("No such path");
    } catch (error) {
      log("connection refused", { error: messageOf(error) });
      socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      return;
    }
    sockets.handleUpgrade(request, socket, head, (opened) => live.connect(opened, code));
  });

  const sweep = async () => {
    const now = Date.now();
    for (const code of store.idleParties(true, now - DEMO_IDLE)) parties.end(code);
    for (const code of store.idleParties(false, now - PARTY_IDLE)) parties.end(code);
    for (const code of store.partialParties(now - KEEP_TRYING)) parties.retry(code);
    try {
      await parties.watchBudgets();
    } catch (error) {
      log("couldn't check open budgets", { error: messageOf(error) });
    }
    await demo.stock();
  };
  const sweeping = setInterval(() => void sweep(), SWEEP);

  // Whatever was unfinished when the last process stopped carries on here.
  settler.kick();
  void demo.stock();

  const address = server.address();
  return {
    port: typeof address === "object" && address ? address.port : options.port,
    store,
    settler,
    sweep,
    async stop() {
      clearInterval(sweeping);
      live.close();
      await settler.stop();
      await new Promise((resolve) => server.close(resolve));
      store.close();
    },
  };
}
