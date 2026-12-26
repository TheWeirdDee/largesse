import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { TransactionFailed } from "./stellar.js";

const DIRECTORY = new URL("../../docs/evidence/gate0/", import.meta.url);

const encode = (value: unknown) =>
  JSON.stringify(
    value,
    (_, entry: unknown) => {
      if (typeof entry === "bigint") return entry.toString();
      if (entry instanceof Uint8Array) return Buffer.from(entry).toString("hex");
      return entry;
    },
    2,
  );

export interface CheckResult {
  pass: boolean;
  [detail: string]: unknown;
}

/** Runs one gate zero check: prints one JSON result, saves it and exits non-zero on failure. */
export async function check(id: string, run: () => Promise<CheckResult>): Promise<void> {
  const startedAt = new Date().toISOString();
  let result: CheckResult;
  try {
    result = await run();
  } catch (error) {
    result = {
      pass: false,
      error: error instanceof Error ? error.message : String(error),
      ...(error instanceof TransactionFailed ? { stage: error.stage, hash: error.hash } : {}),
    };
  }
  const output = encode({ id, startedAt, ...result });
  mkdirSync(DIRECTORY, { recursive: true });
  writeFileSync(new URL(`${id}.json`, DIRECTORY), `${output}\n`);
  console.log(output);
  process.exitCode = result.pass ? 0 : 1;
}

/** Reads one string field from an earlier check's saved result. */
export function earlier(id: string, field: string): string {
  const saved: unknown = JSON.parse(readFileSync(new URL(`${id}.json`, DIRECTORY), "utf8"));
  if (typeof saved === "object" && saved !== null && field in saved) {
    const value: unknown = Reflect.get(saved, field);
    if (typeof value === "string") return value;
  }
  throw new Error(`${id} has no recorded ${field}. Run that check first.`);
}

export function percentile(samples: number[], fraction: number): number {
  const sorted = [...samples].sort((a, b) => a - b);
  const value = sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1)];
  if (value === undefined) throw new Error("No samples");
  return value;
}
