/**
 * Checks a copy of the party server's database, and changes nothing in it. Every total has to match
 * its notes and carry the guest's signature, or the copy is no good.
 *
 *   tsx check-backup.ts <copy.db>
 *
 * How to make a copy and put one back is in docs/security.md.
 */
import { DatabaseSync } from "node:sqlite";
import { hexToBytes } from "@largesse/core";
import { verifyCommitment } from "@largesse/core/verify";
import { PASSPHRASE } from "./lib/stellar.js";

const path = process.argv[2];
if (!path) throw new Error("Name the copy to check");
const db = new DatabaseSync(path, { readOnly: true });

const all = (sql: string) => db.prepare(sql).all();
const count = (sql: string) => Number(all(sql)[0]?.count);

const problems = all("PRAGMA integrity_check")
  .map((row) => String(row.integrity_check))
  .filter((line) => line !== "ok");
if (all("PRAGMA foreign_key_check").length > 0) problems.push("A row points at nothing");

const guests = all(
  `SELECT channel, commitment_key, accepted, signature,
     (SELECT coalesce(sum(note), 0) FROM sprays WHERE guest = guests.id) AS dollars FROM guests`,
);
for (const { channel, commitment_key, accepted, signature, dollars } of guests) {
  const total = BigInt(String(accepted));
  if (total !== BigInt(String(dollars)) * 10_000_000n) {
    problems.push(`${channel}: the total isn't the sum of the notes`);
  }
  const key = String(commitment_key);
  if (!verifyCommitment(key, PASSPHRASE, String(channel), total, hexToBytes(String(signature)))) {
    problems.push(`${channel}: the signature doesn't fit the total`);
  }
}

console.log("schema version", all("PRAGMA user_version")[0]?.user_version);
console.log(guests.length, "budgets,", count("SELECT count(*) AS count FROM sprays"), "notes");
for (const { status, parties } of all(
  "SELECT status, count(*) AS parties FROM parties GROUP BY status",
)) {
  console.log(parties, "parties", status);
}
const last = all("SELECT max(at) AS at FROM sprays")[0]?.at;
if (last) console.log("last note", new Date(Number(last)).toISOString());
if (problems.length > 0) throw new Error(problems.join("\n"));
console.log("The copy is sound");
