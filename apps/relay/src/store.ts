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
  /** Confirmed as received by the celebrant. */
  paid: bigint;
  held: boolean;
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
  paid: bigint | null;
  returned: bigint | null;
  openHash: string | null;
  settlementHash: string | null;
}

export interface BatchRow {
  hash: string;
  code: string;
  envelope: string;
  /** Ids of the guests it settles. */
  guests: string[];
}

export type NewParty = Omit<PartyRow, "status" | "paid" | "held">;
export type NewGuest = Pick<
  GuestRow,
  "id" | "code" | "channel" | "commitmentKey" | "name" | "place" | "deposit" | "signature"
> & { openHash: string | null };

const SCHEMA = `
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
const maybeUnits = (row: Row, column: string) =>
  row[column] === null ? null : BigInt(text(row, column));

const oneOf = <T extends string | number>(value: string | number, options: readonly T[]): T => {
  const found = options.find((option) => option === value);
  if (found === undefined) throw new TypeError(`Unexpected ${value}`);
  return found;
};
const STATUSES = ["open", "paused", "settling", "partial", "settled"] as const;
const STATES = ["open", "closing", "closed", "failed"] as const;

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
  paid: BigInt(text(row, "paid")),
  held: row.held === 1,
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
  openHash: maybeText(row, "open_hash"),
  settlementHash: maybeText(row, "settlement_hash"),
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
    this.#db.exec(SCHEMA);
  }

  close() {
    this.#db.close();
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

  addPayout(code: string, paid: bigint, held: boolean) {
    const party = this.party(code);
    if (!party) return;
    this.#sql("UPDATE parties SET paid = ?, held = ? WHERE code = ?").run(
      String(party.paid + paid),
      held ? 1 : 0,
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

  /** Parties with something left to settle, young enough to keep trying for. */
  partialParties(since: number): string[] {
    return this.#sql("SELECT code FROM parties WHERE status = 'partial' AND created_at >= ?")
      .all(since)
      .map((row) => text(row, "code"));
  }

  partiesSince(demo: boolean, since: number): number {
    const row = this.#sql(
      "SELECT count(*) AS n FROM parties WHERE demo = ? AND created_at >= ?",
    ).get(demo ? 1 : 0, since);
    return row ? number(row, "n") : 0;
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

  guest(id: string): GuestRow | null {
    const row = this.#sql("SELECT * FROM guests WHERE id = ?").get(id);
    return row ? toGuest(row) : null;
  }

  guestByChannel(channel: string): GuestRow | null {
    const row = this.#sql("SELECT * FROM guests WHERE channel = ?").get(channel);
    return row ? toGuest(row) : null;
  }

  openChannels(): string[] {
    return this.#sql("SELECT channel FROM guests WHERE state = 'open'")
      .all()
      .map((row) => text(row, "channel"));
  }

  setHidden(id: string, hidden: boolean) {
    this.#sql("UPDATE guests SET hidden = ? WHERE id = ?").run(hidden ? 1 : 0, id);
  }

  setState(id: string, state: BudgetState) {
    this.#sql("UPDATE guests SET state = ? WHERE id = ?").run(state, id);
  }

  /** Moves every budget of a party that is in one state to another. */
  moveStates(code: string, from: BudgetState, to: BudgetState) {
    this.#sql("UPDATE guests SET state = ? WHERE code = ? AND state = ?").run(to, code, from);
  }

  closeGuest(id: string, paid: bigint, returned: bigint, hash: string) {
    this.#sql(
      `UPDATE guests SET state = 'closed', paid = ?, returned = ?, settlement_hash = ? WHERE id = ?`,
    ).run(String(paid), String(returned), hash, id);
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

  addGrant(address: string) {
    this.#sql("INSERT INTO grants (address, at) VALUES (?, ?)").run(address, Date.now());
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
