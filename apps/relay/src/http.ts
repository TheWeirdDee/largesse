import type { HttpBindings } from "@hono/node-server";
import { hexToBytes, PUBLIC_KEY_BYTES } from "@largesse/core";
import type {
  AllowancesReply,
  ApiError,
  JoinBody,
  NetworkReply,
  SponsorReply,
} from "@largesse/core/wire";
import { StrKey } from "@stellar/stellar-sdk";
import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import type { Chain } from "./chain.js";
import { accountReply, allowanceOf, DAY, type Demo } from "./demo.js";
import { messageOf, Refused } from "./errors.js";
import type { Hub } from "./hub.js";
import { Input } from "./input.js";
import { type Allowances, clientOf, Doors } from "./limits.js";
import { log } from "./log.js";
import { PARTIES_PER_DAY, type Parties, sha256 } from "./parties.js";
import type { Places } from "./places.js";
import { SPONSORED_PER_DAY, type Sponsor } from "./sponsor.js";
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
  place: 409,
  pending: 409,
  slow: 429,
  network: 502,
  busy: 503,
};

export interface Services {
  store: Store;
  chain: Chain;
  parties: Parties;
  demo: Demo;
  sponsor: Sponsor;
  places: Places;
  hub: Hub;
  network: NetworkReply;
  allowances: Allowances;
  allowedOrigins: string[];
  /** The header our host's proxy writes the visitor's address in. Null when there is no proxy. */
  addressHeader: string | null;
}

/** Longer than any phone, password manager or security key makes them today. */
const MOST_CREDENTIAL_BYTES = 256;

type Bound = { Bindings: HttpBindings };

const joining = (body: Input): JoinBody => ({
  channel: body.contract("channel"),
  name: body.text("name", 30),
  place: body.optionalText("place", 30),
  openHash: body.optionalHex("openHash", 32),
  signature: body.hex("signature", 64),
});
const paying = (body: Input) => ({
  funder: body.payee("funder"),
  commitmentKey: body.hex("commitmentKey", 32),
  deposit: body.units("deposit"),
});

export function createHttp({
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
    share: "party" | "demo" | "demoBudget" | "walletGrant" | "sponsored",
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
    if (!StrKey.isValidEd25519PublicKey(value) && !StrKey.isValidContract(value)) {
      throw new Refused("address");
    }
    return value;
  };

  app.get("/health", (context) => context.json({ ok: true, watching: hub.watching }));
  app.get("/allowances", (context) => {
    const since = Date.now() - DAY;
    return context.json({
      ...demo.allowances(),
      parties: allowanceOf(PARTIES_PER_DAY, store.recentParties(false, since)),
      passkeyBudgets: allowanceOf(SPONSORED_PER_DAY, store.recentSponsored(since)),
    } satisfies AllowancesReply);
  });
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
    if (StrKey.isValidContract(wallet)) throw new Refused("address");
    spend(context, "walletGrant");
    return context.json(await doors.through("wallet", () => demo.openAccount(wallet)));
  });

  /** Any of them will do. Taking turns keeps guests who arrive together from waiting in line. */
  app.get("/passkeys/sponsor", (context) => {
    const sponsor = chain.sponsors[Math.floor(Math.random() * chain.sponsors.length)];
    if (!sponsor) throw new Refused("busy", 60);
    return context.json({ sponsor } satisfies SponsorReply);
  });

  app.post("/passkeys", async (context) => {
    const body = await input(context);
    const sponsoredBy = body.account("sponsor");
    const salt = body.hex("salt", 32);
    const passkey = {
      credentialId: body.hexUpTo("credentialId", MOST_CREDENTIAL_BYTES),
      publicKey: body.hex("publicKey", PUBLIC_KEY_BYTES),
    };
    const withDollars = body.flag("dollars");
    // The first byte says that both halves of the point follow, which is all the account can read.
    if (!passkey.publicKey.startsWith("04")) throw new Refused("input");
    spend(context, "walletGrant");
    return context.json(
      await doors.through("wallet", () =>
        demo.openPasskey(sponsoredBy, salt, passkey, withDollars),
      ),
    );
  });

  app.post("/parties", async (context) => {
    const body = await input(context);
    const details = {
      name: body.text("name", 40),
      celebrantName: body.text("celebrantName", 30),
      celebrant: body.payee("celebrantAddress"),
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

  app.post("/parties/:code/budgets", async (context) => {
    const body = await input(context);
    const budget = {
      funder: body.contract("funder"),
      commitmentKey: body.hex("commitmentKey", 32),
      salt: hexToBytes(body.hex("salt", 32)),
      deposit: body.units("deposit"),
      approval: body.base64("approval", 3600),
    };
    const code = context.req.param("code");
    spend(context, "sponsored");
    const opened = await doors.through("sponsored", () => sponsor.openBudget(code, budget));
    return context.json(opened, 201);
  });

  app.post("/parties/:code/places", async (context) => {
    const body = await input(context);
    const wish = { ...joining(body), ...paying(body) };
    const code = context.req.param("code");
    allowances.spend("place", visitor(context));
    await doors.through("join", () => places.reserve(code, wish));
    return context.json({ ok: true }, 201);
  });

  app.post("/parties/:code/places/:channel", async (context) => {
    const { code, channel } = context.req.param();
    const body = await input(context);
    const signature = body.hex("signature", 64);
    if (body.oneOf("do", ["send", "release"]) === "send") places.send(code, channel, signature);
    else await doors.through("join", () => places.release(code, channel, signature));
    return context.json({ ok: true });
  });

  app.post("/parties/:code/guests", async (context) => {
    const guest = joining(await input(context));
    const code = context.req.param("code");
    // A budget that isn't there is looked for eight times, so guessing has to have an end.
    allowances.spend("join", visitor(context));
    const id = await doors.through("join", () => parties.join(code, guest));
    allowances.giveBack("join", visitor(context));
    allowances.giveBack("place", visitor(context));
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
