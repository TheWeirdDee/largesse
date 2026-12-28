import { createServer } from "node:http";
import { getRequestListener } from "@hono/node-server";
import type { NetworkReply } from "@largesse/core/wire";
import { WebSocketServer } from "ws";
import type { Chain } from "./chain.js";
import { Demo } from "./demo.js";
import { messageOf } from "./errors.js";
import { createHttp } from "./http.js";
import { Hub } from "./hub.js";
import { Allowances, clientOf, Shared } from "./limits.js";
import { checkOrigin, Live } from "./live.js";
import { log } from "./log.js";
import { Parties } from "./parties.js";
import { Places } from "./places.js";
import { Settler } from "./settler.js";
import { Sponsor } from "./sponsor.js";
import { Store } from "./store.js";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DEMO_IDLE = 30 * MINUTE;
/** A party nobody ends settles itself after this long without a note. */
const PARTY_IDLE = 72 * HOUR;
const KEEP_TRYING = 7 * 24 * HOUR;
const SWEEP = 5 * MINUTE;
/** Somebody whose answer got lost is waiting, or a refund is. */
const CHECK_PLACES = 20_000;
const LIVE_PATH = /^\/parties\/([0-9A-Z]{6})\/live$/;

export interface RelayOptions {
  port: number;
  databasePath: string;
  allowedOrigins: string[];
  addressHeader: string | null;
  network: NetworkReply;
  grantsPerDay?: number;
  chain: Chain;
}

/** Puts the relay together and starts it. */
export async function startRelay(options: RelayOptions) {
  const { chain, network, allowedOrigins, addressHeader } = options;
  const store = new Store(options.databasePath);
  const hub = new Hub();
  const settler: Settler = new Settler(store, chain, () => parties);
  const parties = new Parties(store, chain, hub, network, () => settler.kick());
  const demo = new Demo(store, chain, parties, network.testCelebrant, options.grantsPerDay);
  const places = new Places(store, chain, network.passphrase, (code, guest) =>
    parties.join(code, guest),
  );
  const sponsor = new Sponsor(store, chain, places);
  const allowances = new Allowances();
  const live = new Live(store, parties, hub, allowances);
  const app = createHttp({
    store,
    chain,
    parties,
    demo,
    sponsor,
    places,
    hub,
    network,
    allowances,
    allowedOrigins,
    addressHeader,
  });

  const server = createServer(getRequestListener(app.fetch));
  await new Promise<void>((resolve) => server.listen(options.port, resolve));
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 2048 });
  server.on("upgrade", (request, socket, head) => {
    const code = LIVE_PATH.exec(request.url ?? "")?.[1];
    const address = clientOf(request, addressHeader);
    // Nobody else listens for this yet, and an error nobody listens for would end the process.
    socket.on("error", () => socket.destroy());
    const refuse = (status: string) => {
      socket.once("finish", () => socket.destroy());
      socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
    };
    if (!allowances.take("connection", address)) {
      refuse(`429 Too Many Requests\r\nRetry-After: ${allowances.wait("connection", address)}`);
      return;
    }
    try {
      checkOrigin(request, allowedOrigins);
      if (!code) throw new Error("No such path");
    } catch (error) {
      log("connection refused", { error: messageOf(error) });
      refuse("403 Forbidden");
      return;
    }
    sockets.handleUpgrade(request, socket, head, (opened) =>
      live.connect(opened, socket, code, address),
    );
  });

  const tidyUp = async () => {
    const now = Date.now();
    for (const code of store.idleParties(true, now - DEMO_IDLE)) parties.end(code);
    for (const code of store.idleParties(false, now - PARTY_IDLE)) parties.end(code);
    for (const code of store.partialParties(now - KEEP_TRYING)) {
      try {
        await settler.recheck(code);
      } catch (error) {
        log("couldn't recheck a party", { code, error: messageOf(error) });
      }
    }
    try {
      await parties.watchBudgets();
    } catch (error) {
      log("couldn't check open budgets", { error: messageOf(error) });
    }
    await demo.stock();
  };
  // With the network down one round can take longer than the time between two.
  const rounds = new Shared<void>();
  const sweep = () => rounds.run("sweep", tidyUp);
  const sweeping = setInterval(() => {
    sweep().catch((error: unknown) => log("couldn't tidy up", { error: messageOf(error) }));
  }, SWEEP);

  const checkPlaces = () => rounds.run("places", () => places.sweep());
  const checking = setInterval(() => {
    checkPlaces().catch((error: unknown) =>
      log("couldn't check places", { error: messageOf(error) }),
    );
  }, CHECK_PLACES);

  // Whatever was unfinished when the last process stopped carries on here.
  settler.kick();
  void demo.stock();

  const address = server.address();
  return {
    port: typeof address === "object" && address ? address.port : options.port,
    store,
    settler,
    sweep,
    checkPlaces,
    async stop() {
      clearInterval(sweeping);
      clearInterval(checking);
      live.close();
      await settler.stop();
      await new Promise((resolve) => server.close(resolve));
      store.close();
    },
  };
}
