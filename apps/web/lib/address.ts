import { DOLLAR, HORIZON_URL } from "./network";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const ACCOUNT_VERSION = 6 << 3;

/** True for a well-formed account address (G...), checksum included. */
export function isAccountAddress(text: string): boolean {
  if (!/^G[A-Z2-7]{55}$/.test(text)) return false;
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const char of text) {
    buffer = (buffer << 5) | ALPHABET.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
      buffer &= (1 << bits) - 1;
    }
  }
  const [low, high] = bytes.slice(33);
  if (bytes[0] !== ACCOUNT_VERSION || low === undefined || high === undefined) return false;
  return crc16(bytes.slice(0, 33)) === (low | (high << 8));
}

function crc16(bytes: number[]): number {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
    crc &= 0xffff;
  }
  return crc;
}

export type ReceiveCheck = "ready" | "cannot-receive" | "unreachable";

/** Asks Horizon whether an account exists and accepts the party dollar. */
export async function checkCanReceive(address: string): Promise<ReceiveCheck> {
  let response: Response;
  try {
    response = await fetch(`${HORIZON_URL}/accounts/${address}`, {
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    return "unreachable";
  }
  if (response.status === 404) return "cannot-receive";
  if (!response.ok) return "unreachable";
  const account: unknown = await response.json();
  return holdsDollar(account) ? "ready" : "cannot-receive";
}

export function holdsDollar(account: unknown): boolean {
  if (typeof account !== "object" || account === null || !("balances" in account)) return false;
  const { balances } = account;
  if (!Array.isArray(balances)) return false;
  return balances.some(
    (line: unknown) =>
      typeof line === "object" &&
      line !== null &&
      "asset_code" in line &&
      "asset_issuer" in line &&
      line.asset_code === DOLLAR.code &&
      line.asset_issuer === DOLLAR.issuer,
  );
}
