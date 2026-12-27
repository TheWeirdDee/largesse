import type { HttpBindings } from "@hono/node-server";
import type { ApiError, NetworkReply } from "@largesse/core/wire";
import { StrKey } from "@stellar/stellar-sdk";
import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import type { Chain } from "./chain.js";
import { accountReply, type Demo } from "./demo.js";
import { messageOf, Refused } from "./errors.js";
import type { Hub } from "./hub.js";
import { Input } from "./input.js";
import { type Allowances, clientOf, Doors } from "./limits.js";
import { log } from "./log.js";
import { type Parties, sha256 } from "./parties.js";
import type { Store } from "./store.js";

const STATUS: Record<ApiError, 400 | 403 | 404 | 409 | 429 | 502 | 503> = {
  input: 400,
  address: 400,
  receive: 400,
  budget: 400,
  signature: 400,
  origin: 403,
  host: 403,
  missing: 404,
  closed: 409,
  full: 409,
  slow: 429,
  network: 502,
  busy: 503,
};

export interface Services {
  store: Store;
  chain: Chain;
  parties: Parties;
  demo: Demo;
  hub: Hub;
  network: NetworkReply;
  allowances: Allowances;
  allowedOrigins: string[];
  /** The header our host's proxy writes the visitor's address in. Null when there is no proxy. */
  addressHeader: string | null;
}

type Bound = { Bindings: HttpBindings };

export function createHttp({
  store,
  chain,
  parties,
  demo,
  hub,
  network,
  allowances,
  allowedOrigins,
  addressHeader,
}: Services) {
  const app = new Hono<Bound>();
  const visitor = (context: Context<Bound>) => clientOf(context.env.incoming, addressHeader);
  const doors = new Doors();

  app.use(
    cors({
      origin: allowedOrigins,
      allowHeaders: ["authorization", "content-type"],
      exposeHeaders: ["retry-after"],
    }),
  );
  app.use(
    bodyLimit({ maxSize: 4096, onError: (context) => context.json({ error: "input" }, 413) }),
  );
  app.use(async (context, next) => {
    context.header("cache-control", "no-store");
    if (context.req.path !== "/health") {
      allowances.spend(context.req.method === "GET" ? "read" : "write", visitor(context));
    }
    await next();
  });

  /** For what we pay for: against the visitor's pace, and against their share of the day. */
  const spend = (
    context: Context<Bound>,
    share: "party" | "demo" | "demoBudget" | "walletGrant",
  ) => {
    allowances.spend("spend", visitor(context));
    allowances.spend(share, visitor(context));
  };
  const input = async (context: Context): Promise<Input> => {
    try {
      return new Input(await context.req.json());
    } catch {
      throw new Refused("input");
    }
  };
  const isHost = (context: Context, code: string): boolean => {
    const token = /^Bearer ([0-9a-f]{64})$/.exec(context.req.header("authorization") ?? "")?.[1];
    return token !== undefined && store.isHost(code, sha256(token));
  };
  const hostOnly = (context: Context, code: string) => {
    if (!isHost(context, code)) throw new Refused("host");
  };
  const address = (context: Context): string => {
    const value = context.req.param("address") ?? "";
    if (!StrKey.isValidEd25519PublicKey(value)) throw new Refused("address");
    return value;
  };

  app.get("/health", (context) => context.json({ ok: true, watching: hub.watching }));
  app.get("/network", (context) => context.json(network));

  app.get("/accounts/:address", async (context) => {
    const asked = address(context);
    allowances.spend("account", visitor(context));
    try {
      return context.json(accountReply(await doors.through("account", () => chain.holder(asked))));
    } catch (error) {
      if (error instanceof Refused) throw error;
      log("couldn't read an account", { error: messageOf(error) });
      throw new Refused("network");
    }
  });

  app.post("/accounts/:address/dollars", async (context) => {
    const wallet = address(context);
    spend(context, "walletGrant");
    return context.json(await doors.through("wallet", () => demo.setUpWallet(wallet)));
  });

  app.post("/accounts/:address/open", async (context) => {
    const wallet = address(context);
    spend(context, "walletGrant");
    return context.json(await doors.through("wallet", () => demo.openAccount(wallet)));
  });

  app.post("/parties", async (context) => {
    const body = await input(context);
    const details = {
      name: body.text("name", 40),
      celebrantName: body.text("celebrantName", 30),
      celebrant: body.account("celebrantAddress"),
      hostName: body.text("hostName", 30),
      date: body.date("date"),
    };
    const token = body.hex("token", 32);
    spend(context, "party");
    const code = await doors.through("party", () => parties.create(details, token));
    return context.json({ code }, 201);
  });

  app.post("/demo", async (context) => {
    const token = (await input(context)).hex("token", 32);
    spend(context, "demo");
    return context.json({ code: await doors.through("demo", () => demo.start(token)) }, 201);
  });

  app.get("/parties/:code", (context) => {
    const code = context.req.param("code");
    return context.json(parties.view(code, isHost(context, code)));
  });

  app.get("/parties/:code/totals", (context) => {
    const code = context.req.param("code");
    hostOnly(context, code);
    return context.json(parties.signedTotals(code));
  });

  app.post("/parties/:code/demo-budget", async (context) => {
    const commitmentKey = (await input(context)).hex("commitmentKey", 32);
    const code = context.req.param("code");
    spend(context, "demoBudget");
    const budget = await doors.through("demoBudget", () => demo.fund(code, commitmentKey));
    return context.json(budget, 201);
  });

  app.post("/parties/:code/guests", async (context) => {
    const body = await input(context);
    const guest = {
      channel: body.contract("channel"),
      name: body.text("name", 30),
      place: body.optionalText("place", 30),
      openHash: body.optionalHex("openHash", 32),
      signature: body.hex("signature", 64),
    };
    const code = context.req.param("code");
    // A budget that isn't there is looked for eight times, so guessing has to have an end.
    allowances.spend("join", visitor(context));
    const id = await doors.through("join", () => parties.join(code, guest));
    allowances.giveBack("join", visitor(context));
    return context.json({ id }, 201);
  });

  app.post("/parties/:code/guests/:id", async (context) => {
    const { code, id } = context.req.param();
    hostOnly(context, code);
    parties.setHidden(code, id, (await input(context)).flag("hidden"));
    return context.json({ ok: true });
  });

  app.post("/parties/:code", async (context) => {
    const code = context.req.param("code");
    hostOnly(context, code);
    const action = (await input(context)).oneOf("do", ["pause", "resume", "end", "retry"]);
    if (action === "end") parties.end(code);
    else if (action === "retry") {
      allowances.spend("retry", code);
      parties.retry(code);
    } else parties.setPaused(code, action === "pause");
    return context.json({ ok: true });
  });

  app.notFound((context) => context.json({ error: "missing" }, 404));
  app.onError((error, context) => {
    if (error instanceof Refused) {
      if (error.retryAfter !== undefined) context.header("retry-after", String(error.retryAfter));
      return context.json({ error: error.reason }, STATUS[error.reason]);
    }
    log("request failed", { path: context.req.routePath, error: messageOf(error) });
    return context.json({ error: "network" }, 500);
  });
  return app;
}
