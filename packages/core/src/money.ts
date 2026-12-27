/** Stellar assets carry seven decimals. Every amount in Largesse is a bigint in these units. */
export const DECIMALS = 7;
export const UNITS_PER_DOLLAR = 10_000_000n;

/** Largest amount a classic Stellar balance can hold (int64). */
export const MAX_UNITS = 9_223_372_036_854_775_807n;

export class MoneyError extends Error {
  override readonly name = "MoneyError";
}

const GROUPED = new Intl.NumberFormat("en-US");
const DECIMAL = /^(0|[1-9]\d*)(?:\.(\d{1,7}))?$/;

/** Parses a plain decimal string such as "12.5" into units. Rejects signs, exponents and spaces. */
export function parseAmount(text: string): bigint {
  const match = DECIMAL.exec(text);
  const whole = match?.[1];
  if (whole === undefined)
    throw new MoneyError("Amount is not a plain decimal with up to 7 places");
  const units = BigInt(whole) * UNITS_PER_DOLLAR + BigInt((match?.[2] ?? "").padEnd(DECIMALS, "0"));
  if (units > MAX_UNITS) throw new MoneyError("Amount is larger than Stellar can hold");
  return units;
}

/** Wire format: a decimal string with exactly seven places. */
export function formatAmount(units: bigint): string {
  assertUnits(units);
  const fraction = (units % UNITS_PER_DOLLAR).toString().padStart(DECIMALS, "0");
  return `${units / UNITS_PER_DOLLAR}.${fraction}`;
}

/** Display format: "$1,412.50". Never rounds up: anything below a cent is cut off. */
export function formatDollars(units: bigint): string {
  assertUnits(units);
  const whole = GROUPED.format(units / UNITS_PER_DOLLAR);
  const cents = (units % UNITS_PER_DOLLAR) / 100_000n;
  return cents === 0n ? `$${whole}` : `$${whole}.${cents.toString().padStart(2, "0")}`;
}

export function dollars(whole: bigint): bigint {
  const units = whole * UNITS_PER_DOLLAR;
  assertUnits(units);
  return units;
}

export function assertUnits(units: bigint): void {
  if (units < 0n) throw new MoneyError("Amount is negative");
  if (units > MAX_UNITS) throw new MoneyError("Amount is larger than Stellar can hold");
}
