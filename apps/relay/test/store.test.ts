import { DatabaseSync } from "node:sqlite";
import { dollars } from "@largesse/core";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { Store } from "../src/store.js";
import { newGuest, newParty, open, temporaryDatabase } from "./setup.js";

/** The tables as the first deployed version made them, with the parts this test reads. */
const FIRST_VERSION = `
  CREATE TABLE parties (
    code TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
    celebrant_name TEXT NOT NULL, celebrant TEXT NOT NULL, host_name TEXT NOT NULL, date TEXT,
    demo INTEGER NOT NULL, status TEXT NOT NULL, contract TEXT NOT NULL, create_hash TEXT,
    paid TEXT NOT NULL DEFAULT '0', held INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL, active_at INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE guests (
    id TEXT PRIMARY KEY, code TEXT NOT NULL REFERENCES parties (code),
    channel TEXT NOT NULL UNIQUE, commitment_key TEXT NOT NULL, name TEXT NOT NULL, place TEXT,
    hidden INTEGER NOT NULL DEFAULT 0, deposit TEXT NOT NULL, accepted TEXT NOT NULL DEFAULT '0',
    signature TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'open', paid TEXT, returned TEXT,
    open_hash TEXT, settlement_hash TEXT
  ) STRICT;
`;

function oldDatabase() {
  const path = temporaryDatabase();
  const db = new DatabaseSync(path);
  db.exec(FIRST_VERSION);
  const party = db.prepare(
    `INSERT INTO parties (code, token_hash, name, celebrant_name, celebrant, host_name, demo,
       status, contract, paid, created_at, active_at)
     VALUES (?, ?, 'Party', 'Mama', 'G', 'Kemi', 0, ?, 'C', ?, 1, 1)`,
  );
  const guest = db.prepare(
    `INSERT INTO guests (id, code, channel, commitment_key, name, deposit, accepted, signature,
       state, paid, returned, settlement_hash)
     VALUES (?, ?, ?, 'k', 'Ada', ?, ?, 's', ?, ?, ?, ?)`,
  );
  const units = (amount: bigint) => String(dollars(amount));
  party.run("GOOD22", "t1", "settled", units(20n));
  guest.run("a", "GOOD22", "C1", units(100n), units(20n), "closed", units(20n), units(80n), "h1");
  // The defect: $80 bounced and stayed in the budget, and the party was called settled.
  party.run("WRONG2", "t2", "settled", units(20n));
  guest.run("b", "WRONG2", "C2", units(100n), units(20n), "closed", units(20n), "0", "h2");
  party.run("LIVE22", "t3", "open", "0");
  guest.run("c", "LIVE22", "C3", units(1000n), units(5n), "open", null, null, null);
  db.close();
  return path;
}

describe("opening a database from the first version", () => {
  it("keeps every party and finds the refunds that were written off", () => {
    const path = oldDatabase();
    const store = new Store(path);
    expect(store.party("GOOD22")).toMatchObject({ status: "settled", received: dollars(20n) });
    expect(store.guest("a")).toMatchObject({ state: "closed", remaining: 0n });
    expect(store.party("WRONG2")).toMatchObject({ status: "partial", held: 0n });
    expect(store.guest("b")).toMatchObject({
      state: "refund_pending",
      paid: dollars(20n),
      returned: 0n,
      remaining: dollars(80n),
      settlementHash: "h2",
    });
    expect(store.party("LIVE22")?.status).toBe("open");
    expect(store.guest("c")).toMatchObject({ state: "open", remaining: null });
    store.close();
  });

  it("changes it once", () => {
    const path = oldDatabase();
    new Store(path).close();
    const store = new Store(path);
    expect(store.guest("b")?.remaining).toBe(dollars(80n));
    store.close();
  });
});

describe("opening a database from the second version", () => {
  it("keeps a party that is waiting for a refund and a payout, and can still finish it", async () => {
    const relay = open();
    const code = await newParty(relay);
    const phone = await newGuest(relay, code, dollars(20n));
    phone.spray(relay, 5);
    const funder = relay.chain.ledger.get(phone.channel)?.funder ?? "";
    relay.chain.trouble = { cannotReceive: new Set([funder]), payoutHeld: true };
    relay.parties.end(code);
    await relay.settler.idle();
    const before = relay.parties.view(code, true);
    relay.close();

    // The same tables without what the third version added.
    const db = new DatabaseSync(relay.path);
    db.exec("ALTER TABLE parties DROP COLUMN ended_at; ALTER TABLE parties DROP COLUMN read_at");
    db.exec("DROP TABLE places; DROP TABLE sponsored; PRAGMA user_version = 2");
    db.close();

    const upgraded = open(relay.path, relay.chain);
    expect(upgraded.parties.view(code, true)).toEqual(before);
    expect(before).toMatchObject({
      status: "partial",
      settlement: { received: "0", held: String(dollars(5n)) },
      guests: [{ state: "refund_pending", remaining: String(dollars(15n)) }],
    });
    relay.chain.trouble = {};
    upgraded.parties.retry(code);
    await upgraded.settler.idle();
    expect(upgraded.parties.view(code, true)).toMatchObject({
      status: "settled",
      settlement: { received: String(dollars(5n)), held: "0" },
      guests: [{ state: "closed", returned: String(dollars(15n)), remaining: "0" }],
    });
  });
});

describe("opening a database from the third version", () => {
  it("goes on looking after a party for a week after it ended, however old it is", async () => {
    const DAY = 24 * 60 * 60 * 1000;
    const relay = open();
    const [old, fresh] = [await newParty(relay), await newParty(relay)];
    const guests = [await newGuest(relay, old), await newGuest(relay, fresh)];
    const funders = guests.map(({ channel }) => relay.chain.ledger.get(channel)?.funder ?? "");
    relay.chain.trouble = { cannotReceive: new Set(funders) };
    relay.parties.end(old);
    await relay.settler.idle();
    relay.close();

    const db = new DatabaseSync(relay.path);
    db.exec("ALTER TABLE parties DROP COLUMN ended_at; DROP TABLE places; DROP TABLE sponsored");
    db.exec("PRAGMA user_version = 3");
    // Both were set up ten days ago, and only the first one is over.
    db.prepare("UPDATE parties SET created_at = ?").run(Date.now() - 10 * DAY);
    db.close();

    const upgraded = open(relay.path, relay.chain);
    upgraded.parties.end(fresh);
    await upgraded.settler.idle();
    expect(upgraded.parties.view(fresh, true).status).toBe("partial");
    expect(upgraded.store.partialParties(Date.now() - 7 * DAY)).toEqual([fresh]);
    // Trying again doesn't start the week again.
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 8 * DAY);
    onTestFinished(() => vi.mocked(Date.now).mockRestore());
    upgraded.parties.retry(fresh);
    await upgraded.settler.idle();
    expect(upgraded.parties.view(fresh, true).status).toBe("partial");
    expect(upgraded.store.partialParties(Date.now() - 7 * DAY)).toEqual([]);
  });
});
