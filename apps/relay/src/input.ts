import { StrKey } from "@stellar/stellar-sdk";
import { Refused } from "./errors.js";

/** Reads fields out of a JSON body and refuses anything that isn't exactly what was asked for. */
export class Input {
  readonly #fields: Map<string, unknown>;

  constructor(body: unknown) {
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      throw new Refused("input");
    }
    this.#fields = new Map(Object.entries(body));
  }

  /** Trimmed, one line, no control or invisible formatting characters. */
  text(name: string, max: number): string {
    const value = this.optionalText(name, max);
    if (value === null) throw new Refused("input");
    return value;
  }

  optionalText(name: string, max: number): string | null {
    const value = this.#fields.get(name) ?? null;
    if (value === null) return null;
    if (typeof value !== "string") throw new Refused("input");
    const clean = value
      .normalize("NFC")
      .replace(/[\p{Cc}\p{Cf}\s]+/gu, " ")
      .trim();
    if ([...clean].length > max) throw new Refused("input");
    return clean === "" ? null : clean;
  }

  hex(name: string, bytes: number): string {
    const value = this.#fields.get(name);
    if (typeof value !== "string" || value.length !== bytes * 2 || !/^[0-9a-f]+$/.test(value)) {
      throw new Refused("input");
    }
    return value;
  }

  optionalHex(name: string, bytes: number): string | null {
    return (this.#fields.get(name) ?? null) === null ? null : this.hex(name, bytes);
  }

  contract(name: string): string {
    const value = this.#fields.get(name);
    if (typeof value !== "string" || !StrKey.isValidContract(value)) throw new Refused("input");
    return value;
  }

  account(name: string): string {
    const value = this.#fields.get(name);
    if (typeof value !== "string" || !StrKey.isValidEd25519PublicKey(value)) {
      throw new Refused("address");
    }
    return value;
  }

  /** Someone who can be paid: an account, or the contract that is a passkey's account. */
  payee(name: string): string {
    const value = this.#fields.get(name);
    return typeof value === "string" && StrKey.isValidContract(value) ? value : this.account(name);
  }

  /** Whole units of the dollar, as a decimal string. */
  units(name: string): bigint {
    const value = this.#fields.get(name);
    if (typeof value !== "string" || !/^[1-9]\d{0,17}$/.test(value)) throw new Refused("input");
    return BigInt(value);
  }

  base64(name: string, most: number): string {
    const value = this.#fields.get(name);
    if (typeof value !== "string" || value.length > most || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
      throw new Refused("input");
    }
    return value;
  }

  /** Bytes in hex of a length that isn't fixed. */
  hexUpTo(name: string, bytes: number): string {
    const value = this.#fields.get(name);
    if (
      typeof value !== "string" ||
      value.length > 2 * bytes ||
      !/^(?:[0-9a-f]{2})+$/.test(value)
    ) {
      throw new Refused("input");
    }
    return value;
  }

  date(name: string): string | null {
    const value = this.optionalText(name, 10);
    if (value === null) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) {
      throw new Refused("input");
    }
    return value;
  }

  oneOf<T extends string>(name: string, options: readonly T[]): T {
    const found = options.find((option) => option === this.#fields.get(name));
    if (found === undefined) throw new Refused("input");
    return found;
  }

  flag(name: string): boolean {
    const value = this.#fields.get(name);
    if (typeof value !== "boolean") throw new Refused("input");
    return value;
  }
}
