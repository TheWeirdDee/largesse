import { DatabaseSync, type SQLOutputValue } from "node:sqlite";
import type { BudgetState, NoteValue, PartyStatus, WireSpray } from "@largesse/core/wire";
import { NOTES } from "@largesse/core/wire";

export interface PartyRow {
  code: string;
  name: string;
  celebrantName: string;
  celebrant: string;
  hostName: string;
  date: string | null;
  demo: boolean;
  status: PartyStatus;
  contract: string;
  createHash: string | null;
  /** What reached the celebrant's account. */
  received: bigint;
  /** What the party contract still keeps because the celebrant's account couldn't take it. */
  held: bigint;
  /** The ledger these books were last read at. An older reading says nothing new. */
  readAt: number;
}

export interface GuestRow {
  id: string;
  code: string;
  channel: string;
  commitmentKey: string;
  name: string;
  place: string | null;
  hidden: boolean;
  deposit: bigint;
  accepted: bigint;
  /** Signs `accepted`. There is always one, because joining takes a signature for zero. */
  signature: string;
  state: BudgetState;
  /** Paid out of the budget for the celebrant. Null, like the next two, until a settlement looks. */
  paid: bigint | null;
  /** Given back to the guest. */
  returned: bigint | null;
  /** Still in the budget. The three always add up to the deposit. */
  remaining: bigint | null;
  openHash: string | null;
  settlementHash: string | null;
}

/** Kept for a guest whose budget isn't open yet, or not known to be. */
export interface PlaceRow {
  channel: string;
  code: string;
  funder: string;
  commitmentKey: string;
  deposit: bigint;
  name: string;
  place: string | null;
  openHash: string | null;
  signature: string;
  state: "held" | "sent";
  at: number;
  /** Where Stellar was when it was asked for. */
  ledger: number;
}

/** Where a budget's money was when the ledger was last read. */
export interface Standing {
  state: BudgetState;
  deposit: bigint;
  paid: bigint;
  returned: bigint;
  remaining: bigint;
}

export interface BatchRow {
  hash: string;
  code: string;
  envelope: string;
  /** Ids of the guests it settles. */
  guests: string[];
}

export type NewParty = Omit<PartyRow, "status" | "received" | "held" | "readAt">;
export type NewGuest = Pick<
  GuestRow,
  "id" | "code" | "channel" | "commitmentKey" | "name" | "place" | "deposit" | "signature"
> & { openHash: string | null };

const FIRST = `
  CREATE TABLE IF NOT EXISTS parties (
    code TEXT PRIMARY KEY,
    token_hash TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    celebrant_name TEXT NOT NULL,
    celebrant TEXT NOT NULL,
    host_name TEXT NOT NULL,
    date TEXT,
    demo INTEGER NOT NULL,
    status TEXT NOT NULL,
    contract TEXT NOT NULL,
    create_hash TEXT,
    paid TEXT NOT NULL DEFAULT '0',
    held INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    active_at INTEGER NOT NULL
  ) STRICT;

  CREATE TABLE IF NOT EXISTS guests (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL REFERENCES parties (code),
    channel TEXT NOT NULL UNIQUE,
    commitment_key TEXT NOT NULL,
    name TEXT NOT NULL,
    place TEXT,
    hidden INTEGER NOT NULL DEFAULT 0,
    deposit TEXT NOT NULL,
    accepted TEXT NOT NULL DEFAULT '0',
    signature TEXT NOT NULL,
    state TEXT NOT NULL DEFAULT 'open',
    paid TEXT,
    returned TEXT,
    open_hash TEXT,
    settlement_hash TEXT
  ) STRICT;
  CREATE INDEX IF NOT EXISTS guests_by_party ON guests (code, state);

  CREATE TABLE IF NOT EXISTS sprays (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL,
    guest TEXT NOT NULL REFERENCES guests (id),
    note INTEGER NOT NULL,
    total TEXT NOT NULL,
    signature TEXT NOT NULL,
    at INTEGER NOT NULL,
    UNIQUE (guest, total)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS sprays_by_party ON sprays (code, seq);

  CREATE TABLE IF NOT EXISTS batches (
    hash TEXT PRIMARY KEY,
    code TEXT NOT NULL REFERENCES parties (code),
    envelope TEXT NOT NULL,
    guests TEXT NOT NULL,
    state TEXT NOT NULL,
    reason TEXT,
    created_at INTEGER NOT NULL
  ) STRICT;

  CREATE TABLE IF NOT EXISTS spare_parties (
    contract TEXT PRIMARY KEY,
    hash TEXT,
    created_at INTEGER NOT NULL
  ) STRICT;

  CREATE TABLE IF NOT EXISTS grants (address TEXT NOT NULL, at INTEGER NOT NULL) STRICT;
`;

/**
 * The first version closed a budget even when the guest's refund had bounced. It did store what
 * really went back, so whatever is missing from the deposit is what is still in the budget.
 */
const REMAINING = `
  ALTER TABLE guests ADD COLUMN remaining TEXT;
  UPDATE guests SET remaining = CAST(
    CAST(deposit AS INTEGER) - CAST(paid AS INTEGER) - CAST(returned AS INTEGER) AS TEXT
  ) WHERE state = 'closed';
  UPDATE guests SET state = 'refund_pending' WHERE state = 'closed' AND remaining <> '0';
  UPDATE parties SET status = 'partial'
    WHERE status = 'settled' AND code IN (SELECT code FROM guests WHERE state = 'refund_pending');

  ALTER TABLE parties RENAME COLUMN paid TO received;
  ALTER TABLE parties DROP COLUMN held;
  ALTER TABLE parties ADD COLUMN held TEXT NOT NULL DEFAULT '0';

  CREATE TABLE demo_budgets (
    code TEXT NOT NULL REFERENCES parties (code),
    commitment_key TEXT NOT NULL,
    at INTEGER NOT NULL,
    PRIMARY KEY (code, commitment_key)
  ) STRICT;
`;

const READ_AT = "ALTER TABLE parties ADD COLUMN read_at INTEGER NOT NULL DEFAULT 0";

const ENDED_AT = "ALTER TABLE parties ADD COLUMN ended_at INTEGER";

/** Budgets we paid the network's fee for. The money in them is always the guest's. */
const SPONSORED = `
  CREATE TABLE sponsored (
    channel TEXT PRIMARY KEY,
    funder TEXT NOT NULL,
    at INTEGER NOT NULL
  ) STRICT;
`;

const PLACES = `
  CREATE TABLE places (
    channel TEXT PRIMARY KEY,
    code TEXT NOT NULL REFERENCES parties (code),
    funder TEXT NOT NULL,
    commitment_key TEXT NOT NULL,
    deposit TEXT NOT NULL,
    name TEXT NOT NULL,
    place TEXT,
    open_hash TEXT,
    signature TEXT NOT NULL,
    state TEXT NOT NULL DEFAULT 'held',
    at INTEGER NOT NULL,
    ledger INTEGER NOT NULL
  ) STRICT;
  CREATE UNIQUE INDEX places_by_party ON places (code, funder);
`;

/** Run once each, in order. The database remembers how many it has had. */
const VERSIONS = [FIRST, REMAINING, READ_AT, ENDED_AT, SPONSORED, PLACES];

/** The disk holds 500 MB, and the write-ahead log needs some of that. */
const MOST_BYTES = 350 * 1024 * 1024;

type Row = Record<string, SQLOutputValue>;

const text = (row: Row, column: string): string => {
  const value = row[column];
  if (typeof value !== "string") throw new TypeError(`${column} is not text`);
  return value;
};
const maybeText = (row: Row, column: string) => (row[column] === null ? null : text(row, column));
const number = (row: Row, column: string): number => {
  const value = row[column];
  if (typeof value !== "number") throw new TypeError(`${column} is not a number`);
  return value;
};
/** How many there were lately, and when the first of them was. */
export interface Recent {
  count: number;
  first: number | null;
}
const recent = (row: Row | undefined): Recent => ({
  count: row ? number(row, "n") : 0,
  first: row && row.first !== null ? number(row, "first") : null,
});
const maybeUnits = (row: Row, column: string) =>
  row[column] === null ? null : BigInt(text(row, column));

const oneOf = <T extends string | number>(value: string | number, options: readonly T[]): T => {
  const found = options.find((option) => option === value);
  if (found === undefined) throw new TypeError(`Unexpected ${value}`);
  return found;
};
const STATUSES = ["open", "paused", "settling", "partial", "settled"] as const;
const STATES = ["open", "closing", "refund_pending", "closed", "failed"] as const;

const toParty = (row: Row): PartyRow => ({
  code: text(row, "code"),
  name: text(row, "name"),
  celebrantName: text(row, "celebrant_name"),
  celebrant: text(row, "celebrant"),
  hostName: text(row, "host_name"),
  date: maybeText(row, "date"),
  demo: row.demo === 1,
  status: oneOf(text(row, "status"), STATUSES),
  contract: text(row, "contract"),
  createHash: maybeText(row, "create_hash"),
  received: BigInt(text(row, "received")),
  held: BigInt(text(row, "held")),
  readAt: number(row, "read_at"),
});

const toGuest = (row: Row): GuestRow => ({
  id: text(row, "id"),
  code: text(row, "code"),
  channel: text(row, "channel"),
  commitmentKey: text(row, "commitment_key"),
  name: text(row, "name"),
  place: maybeText(row, "place"),
  hidden: row.hidden === 1,
  deposit: BigInt(text(row, "deposit")),
  accepted: BigInt(text(row, "accepted")),
  signature: text(row, "signature"),
  state: oneOf(text(row, "state"), STATES),
  paid: maybeUnits(row, "paid"),
  returned: maybeUnits(row, "returned"),
  remaining: maybeUnits(row, "remaining"),
  openHash: maybeText(row, "open_hash"),
  settlementHash: maybeText(row, "settlement_hash"),
});

const toPlace = (row: Row): PlaceRow => ({
  channel: text(row, "channel"),
  code: text(row, "code"),
  funder: text(row, "funder"),
  commitmentKey: text(row, "commitment_key"),
  deposit: BigInt(text(row, "deposit")),
  name: text(row, "name"),
  place: maybeText(row, "place"),
  openHash: maybeText(row, "open_hash"),
  signature: text(row, "signature"),
  state: oneOf(text(row, "state"), ["held", "sent"]),
  at: number(row, "at"),
  ledger: number(row, "ledger"),
});

const toSpray = (row: Row): WireSpray => ({
  seq: number(row, "seq"),
  guest: text(row, "guest"),
  note: oneOf(number(row, "note"), NOTES),
  total: text(row, "total"),
  at: number(row, "at"),
});

/** The relay's only memory. Every write is on disk before the call returns. */
export class Store {
  readonly #db: DatabaseSync;
  readonly #statements = new Map<string, ReturnType<DatabaseSync["prepare"]>>();

  constructor(path: string) {
    this.#db = new DatabaseSync(path);
    this.#db.exec("PRAGMA journal_mode = WAL");
    // FULL waits for the disk on every commit. An acknowledged note must survive a power cut.
    this.#db.exec("PRAGMA synchronous = FULL");
    this.#db.exec("PRAGMA foreign_keys = ON");
    this.#upgrade();
  }

  #upgrade() {
    const row = this.#db.prepare("PRAGMA user_version").get();
    const done = row ? number(row, "user_version") : 0;
    for (const [i, version] of VERSIONS.entries()) {
      if (i < done) continue;
      this.transaction(() => {
        this.#db.exec(version);
        this.#db.exec(`PRAGMA user_version = ${i + 1}`);
      });
    }
  }

  close() {
    this.#db.close();
  }

  /** How long one write takes to reach the disk, in milliseconds. No note is accepted faster. */
  timeWrite(): number {
    const ROUNDS = 20;
    const row = this.#sql("PRAGMA user_version").get();
    const version = row ? number(row, "user_version") : 0;
    const startedAt = performance.now();
    for (let i = 0; i < ROUNDS; i++) this.#db.exec(`PRAGMA user_version = ${version}`);
    return Math.round(((performance.now() - startedAt) / ROUNDS) * 10) / 10;
  }

  /** Time to turn new parties away, so that the ones going on never meet a full disk. */
  isNearlyFull(most = MOST_BYTES): boolean {
    const [pages, size] = ["page_count", "page_size"].map((name) => {
      const row = this.#sql(`PRAGMA ${name}`).get();
      return row ? number(row, name) : 0;
    });
    return (pages ?? 0) * (size ?? 0) > most;
  }

  transaction<T>(work: () => T): T {
    this.#db.exec("BEGIN IMMEDIATE");
    try {
      const result = work();
      this.#db.exec("COMMIT");
      return result;
    } catch (error) {
      this.#db.exec("ROLLBACK");
      throw error;
    }
  }

  // Parties

  addParty(party: NewParty, tokenHash: string) {
    const now = Date.now();
    this.#sql(
      `INSERT INTO parties (code, token_hash, name, celebrant_name, celebrant, host_name, date, demo,
        status, contract, create_hash, created_at, active_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?)`,
    ).run(
      party.code,
      tokenHash,
      party.name,
      party.celebrantName,
      party.celebrant,
      party.hostName,
      party.date,
      party.demo ? 1 : 0,
      party.contract,
      party.createHash,
      now,
      now,
    );
  }

  party(code: string): PartyRow | null {
    const row = this.#sql("SELECT * FROM parties WHERE code = ?").get(code);
    return row ? toParty(row) : null;
  }

  partyByToken(tokenHash: string): PartyRow | null {
    const row = this.#sql("SELECT * FROM parties WHERE token_hash = ?").get(tokenHash);
    return row ? toParty(row) : null;
  }

  isHost(code: string, tokenHash: string): boolean {
    return this.partyByToken(tokenHash)?.code === code;
  }

  setStatus(code: string, status: PartyStatus) {
    this.#sql("UPDATE parties SET status = ?, active_at = ? WHERE code = ?").run(
      status,
      Date.now(),
      code,
    );
  }

  /** The first time counts. Settling again later doesn't make a party younger. */
  setEnded(code: string) {
    this.#sql("UPDATE parties SET ended_at = coalesce(ended_at, ?) WHERE code = ?").run(
      Date.now(),
      code,
    );
  }

  /** What has left a party's budgets for the celebrant, whether or not it has reached them. */
  collected(code: string): bigint {
    return this.guests(code).reduce((sum, { paid }) => sum + (paid ?? 0n), 0n);
  }

  recordPayout(
    code: string,
    { received, held, readAt }: Pick<PartyRow, "received" | "held" | "readAt">,
  ) {
    this.#sql("UPDATE parties SET received = ?, held = ?, read_at = ? WHERE code = ?").run(
      String(received),
      String(held),
      readAt,
      code,
    );
  }

  /** Unsettled parties nobody has touched since the given time. */
  idleParties(demo: boolean, before: number): string[] {
    return this.#sql(
      "SELECT code FROM parties WHERE demo = ? AND status IN ('open', 'paused') AND active_at < ?",
    )
      .all(demo ? 1 : 0, before)
      .map((row) => text(row, "code"));
  }

  /** Parties with something left to settle that ended recently enough to keep trying for. */
  partialParties(since: number): string[] {
    return this.#sql(
      "SELECT code FROM parties WHERE status = 'partial' AND coalesce(ended_at, created_at) >= ?",
    )
      .all(since)
      .map((row) => text(row, "code"));
  }

  recentParties(demo: boolean, since: number): Recent {
    return recent(
      this.#sql(
        "SELECT count(*) AS n, min(created_at) AS first FROM parties WHERE demo = ? AND created_at >= ?",
      ).get(demo ? 1 : 0, since),
    );
  }

  // Guests

  addGuest(guest: NewGuest) {
    this.#sql(
      `INSERT INTO guests (id, code, channel, commitment_key, name, place, deposit, signature, open_hash)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      guest.id,
      guest.code,
      guest.channel,
      guest.commitmentKey,
      guest.name,
      guest.place,
      String(guest.deposit),
      guest.signature,
      guest.openHash,
    );
    this.#touch(guest.code);
  }

  /** In the order they joined. */
  guests(code: string): GuestRow[] {
    return this.#sql("SELECT * FROM guests WHERE code = ? ORDER BY rowid").all(code).map(toGuest);
  }

  countGuests(code: string): number {
    const row = this.#sql("SELECT count(*) AS n FROM guests WHERE code = ?").get(code);
    return row ? number(row, "n") : 0;
  }

  /** Guests, and those who have a place while they pay. */
  countTaken(code: string): number {
    const row = this.#sql("SELECT count(*) AS n FROM places WHERE code = ?").get(code);
    return this.countGuests(code) + (row ? number(row, "n") : 0);
  }

  // Places

  addPlace(place: Omit<PlaceRow, "state">) {
    this.#sql(
      `INSERT INTO places (channel, code, funder, commitment_key, deposit, name, place, open_hash,
         signature, at, ledger)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      place.channel,
      place.code,
      place.funder,
      place.commitmentKey,
      String(place.deposit),
      place.name,
      place.place,
      place.openHash,
      place.signature,
      place.at,
      place.ledger,
    );
    this.#touch(place.code);
  }

  place(channel: string): PlaceRow | null {
    const row = this.#sql("SELECT * FROM places WHERE channel = ?").get(channel);
    return row ? toPlace(row) : null;
  }

  /** One account has one place at a party at a time, until it has paid. */
  placeOf(code: string, funder: string): PlaceRow | null {
    const row = this.#sql("SELECT * FROM places WHERE code = ? AND funder = ?").get(code, funder);
    return row ? toPlace(row) : null;
  }

  places(): PlaceRow[] {
    return this.#sql("SELECT * FROM places ORDER BY at").all().map(toPlace);
  }

  sendPlace(channel: string) {
    this.#sql("UPDATE places SET state = 'sent' WHERE channel = ?").run(channel);
  }

  setPlaceHash(channel: string, hash: string) {
    this.#sql("UPDATE places SET open_hash = ? WHERE channel = ?").run(hash, channel);
  }

  removePlace(channel: string) {
    this.#sql("DELETE FROM places WHERE channel = ?").run(channel);
  }

  guest(id: string): GuestRow | null {
    const row = this.#sql("SELECT * FROM guests WHERE id = ?").get(id);
    return row ? toGuest(row) : null;
  }

  guestByChannel(channel: string): GuestRow | null {
    const row = this.#sql("SELECT * FROM guests WHERE channel = ?").get(channel);
    return row ? toGuest(row) : null;
  }

  /** Budgets of parties still going on that could need settling before the end. */
  openChannels(): string[] {
    return this.#sql(
      `SELECT channel FROM guests JOIN parties USING (code)
       WHERE status IN ('open', 'paused') AND state IN ('open', 'failed')`,
    )
      .all()
      .map((row) => text(row, "channel"));
  }

  setHidden(id: string, hidden: boolean) {
    this.#sql("UPDATE guests SET hidden = ? WHERE id = ?").run(hidden ? 1 : 0, id);
  }

  setState(id: string, state: BudgetState) {
    this.#sql("UPDATE guests SET state = ? WHERE id = ?").run(state, id);
  }

  /** Puts every budget of a party that isn't finished in line to be settled. */
  closeAll(code: string) {
    this.#sql("UPDATE guests SET state = 'closing' WHERE code = ? AND state <> 'closed'").run(code);
  }

  /** The first transaction that closed a budget stays its settlement, even if a refund follows. */
  recordBudget(id: string, standing: Standing, hash: string | null) {
    this.#sql(
      `UPDATE guests SET state = ?, deposit = ?, paid = ?, returned = ?, remaining = ?,
         settlement_hash = coalesce(settlement_hash, ?) WHERE id = ?`,
    ).run(
      standing.state,
      String(standing.deposit),
      String(standing.paid),
      String(standing.returned),
      String(standing.remaining),
      hash,
      id,
    );
  }

  // Notes

  /** Stores the note and the new total together. */
  addSpray(guest: GuestRow, note: NoteValue, total: bigint, signature: string): WireSpray {
    const at = Date.now();
    return this.transaction(() => {
      const { lastInsertRowid } = this.#sql(
        "INSERT INTO sprays (code, guest, note, total, signature, at) VALUES (?, ?, ?, ?, ?, ?)",
      ).run(guest.code, guest.id, note, String(total), signature, at);
      this.#sql("UPDATE guests SET accepted = ?, signature = ? WHERE id = ?").run(
        String(total),
        signature,
        guest.id,
      );
      this.#touch(guest.code);
      return { seq: Number(lastInsertRowid), guest: guest.id, note, total: String(total), at };
    });
  }

  hasSpray(guest: string, total: bigint): boolean {
    const found = this.#sql("SELECT 1 FROM sprays WHERE guest = ? AND total = ?");
    return found.get(guest, String(total)) !== undefined;
  }

  /** Newest first. */
  recentSprays(code: string, count: number): WireSpray[] {
    return this.#sql("SELECT * FROM sprays WHERE code = ? ORDER BY seq DESC LIMIT ?")
      .all(code, count)
      .map(toSpray);
  }

  // Settlement

  /** Guests waiting to be settled at one party, leaving out those already in a sent batch. */
  closingGuests(code: string, limit: number): GuestRow[] {
    return this.#sql(
      "SELECT * FROM guests WHERE code = ? AND state = 'closing' ORDER BY rowid LIMIT ?",
    )
      .all(code, limit)
      .map(toGuest);
  }

  partiesWithClosing(): string[] {
    return this.#sql(
      `SELECT DISTINCT code FROM guests WHERE state = 'closing'
       UNION SELECT code FROM parties WHERE status = 'settling'`,
    )
      .all()
      .map((row) => text(row, "code"));
  }

  addBatch(batch: BatchRow) {
    this.#sql(
      `INSERT INTO batches (hash, code, envelope, guests, state, created_at)
       VALUES (?, ?, ?, ?, 'sent', ?)`,
    ).run(batch.hash, batch.code, batch.envelope, JSON.stringify(batch.guests), Date.now());
  }

  finishBatch(hash: string, state: "confirmed" | "failed" | "dropped", reason: string | null) {
    this.#sql("UPDATE batches SET state = ?, reason = ? WHERE hash = ?").run(state, reason, hash);
  }

  /** Batches that were sent and whose result isn't known yet. */
  sentBatches(): BatchRow[] {
    return this.#sql("SELECT * FROM batches WHERE state = 'sent' ORDER BY rowid")
      .all()
      .map((row) => ({
        hash: text(row, "hash"),
        code: text(row, "code"),
        envelope: text(row, "envelope"),
        guests: JSON.parse(text(row, "guests")),
      }));
  }

  confirmedBatches(code: string): string[] {
    return this.#sql(
      "SELECT hash FROM batches WHERE code = ? AND state = 'confirmed' ORDER BY rowid",
    )
      .all(code)
      .map((row) => text(row, "hash"));
  }

  // Demo and test dollars

  addSpare(contract: string, hash: string | null) {
    this.#sql("INSERT INTO spare_parties (contract, hash, created_at) VALUES (?, ?, ?)").run(
      contract,
      hash,
      Date.now(),
    );
  }

  /** Drops spares older than the given time, then says how many are left. */
  countSpares(since: number): number {
    this.#sql("DELETE FROM spare_parties WHERE created_at < ?").run(since);
    const row = this.#sql("SELECT count(*) AS n FROM spare_parties").get();
    return row ? number(row, "n") : 0;
  }

  takeSpare(): { contract: string; hash: string | null } | null {
    const row = this.#sql(
      `DELETE FROM spare_parties WHERE contract =
         (SELECT contract FROM spare_parties ORDER BY created_at LIMIT 1)
       RETURNING contract, hash`,
    ).get();
    return row ? { contract: text(row, "contract"), hash: maybeText(row, "hash") } : null;
  }

  hasDemoBudget(code: string, commitmentKey: string): boolean {
    const found = this.#sql("SELECT 1 FROM demo_budgets WHERE code = ? AND commitment_key = ?");
    return found.get(code, commitmentKey) !== undefined;
  }

  addDemoBudget(code: string, commitmentKey: string) {
    this.#sql("INSERT INTO demo_budgets (code, commitment_key, at) VALUES (?, ?, ?)").run(
      code,
      commitmentKey,
      Date.now(),
    );
  }

  countDemoBudgets(since: number, code?: string): number {
    const row =
      code === undefined
        ? this.#sql("SELECT count(*) AS n FROM demo_budgets WHERE at >= ?").get(since)
        : this.#sql("SELECT count(*) AS n FROM demo_budgets WHERE at >= ? AND code = ?").get(
            since,
            code,
          );
    return row ? number(row, "n") : 0;
  }

  addGrant(address: string) {
    this.#sql("INSERT INTO grants (address, at) VALUES (?, ?)").run(address, Date.now());
  }

  /** `G` for wallets and `C` for accounts that belong to a passkey. */
  recentGrants(since: number, kind: "G" | "C"): Recent {
    return recent(
      this.#sql(
        "SELECT count(*) AS n, min(at) AS first FROM grants WHERE at >= ? AND substr(address, 1, 1) = ?",
      ).get(since, kind),
    );
  }

  recentDemoBudgets(since: number): Recent {
    return recent(
      this.#sql("SELECT count(*) AS n, min(at) AS first FROM demo_budgets WHERE at >= ?").get(
        since,
      ),
    );
  }

  recentSponsored(since: number): Recent {
    return recent(
      this.#sql("SELECT count(*) AS n, min(at) AS first FROM sponsored WHERE at >= ?").get(since),
    );
  }

  countGrants(since: number, address?: string): number {
    const row =
      address === undefined
        ? this.#sql("SELECT count(*) AS n FROM grants WHERE at >= ?").get(since)
        : this.#sql("SELECT count(*) AS n FROM grants WHERE at >= ? AND address = ?").get(
            since,
            address,
          );
    return row ? number(row, "n") : 0;
  }

  hasSponsored(channel: string): boolean {
    return this.#sql("SELECT 1 FROM sponsored WHERE channel = ?").get(channel) !== undefined;
  }

  addSponsored(channel: string, funder: string) {
    this.#sql("INSERT INTO sponsored (channel, funder, at) VALUES (?, ?, ?)").run(
      channel,
      funder,
      Date.now(),
    );
  }

  countSponsored(since: number, funder?: string): number {
    const row =
      funder === undefined
        ? this.#sql("SELECT count(*) AS n FROM sponsored WHERE at >= ?").get(since)
        : this.#sql("SELECT count(*) AS n FROM sponsored WHERE at >= ? AND funder = ?").get(
            since,
            funder,
          );
    return row ? number(row, "n") : 0;
  }

  #touch(code: string) {
    this.#sql("UPDATE parties SET active_at = ? WHERE code = ?").run(Date.now(), code);
  }

  #sql(source: string) {
    const known = this.#statements.get(source);
    if (known) return known;
    const statement = this.#db.prepare(source);
    this.#statements.set(source, statement);
    return statement;
  }
}
