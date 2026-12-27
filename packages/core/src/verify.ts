import { createPublicKey, verify } from "node:crypto";
import { commitmentBytes } from "./commitment.js";
import { hexToBytes } from "./hex.js";

const SIGNATURE_BYTES = 64;
const KEY_HEX = /^[0-9a-f]{64}$/;
/** What comes before the 32 bytes of every ed25519 public key in a DER file. */
const DER_START = hexToBytes("302a300506032b6570032100");

/**
 * The points of small order, in every way they can be written, without the sign bit. As a key, or at
 * the start of a signature, one of these lets a signature fit messages nobody signed.
 */
const SMALL_POINTS = new Set([
  "0000000000000000000000000000000000000000000000000000000000000000",
  "0100000000000000000000000000000000000000000000000000000000000000",
  "26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc05",
  "c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac037a",
  "ecffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f",
  "edffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f",
  "eeffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f",
]);

function isSmall(point: Uint8Array): boolean {
  const unsigned = Buffer.from(point);
  unsigned[31] = (unsigned[31] ?? 0) & 0x7f;
  return SMALL_POINTS.has(unsigned.toString("hex"));
}

/**
 * Whether the contract will accept this signature. `commitmentKey` is the raw 32 byte ed25519
 * public key as lowercase hex.
 *
 * The network checks signatures more strictly than the Stellar SDK does. A guest could make a key
 * whose signatures pass the SDK's check and can never be collected, so this follows the network's
 * rules: no points of small order, and no allowance for the small part of a key. Node's own check
 * keeps the second rule. It runs in Node only, which is why it isn't part of the main export.
 */
export function verifyCommitment(
  commitmentKey: string,
  networkPassphrase: string,
  channelId: string,
  cumulative: bigint,
  signature: Uint8Array,
): boolean {
  if (!KEY_HEX.test(commitmentKey) || signature.length !== SIGNATURE_BYTES) return false;
  return verifyStrictly(
    hexToBytes(commitmentKey),
    commitmentBytes(networkPassphrase, channelId, cumulative),
    signature,
  );
}

export function verifyStrictly(
  key: Uint8Array,
  message: Uint8Array,
  signature: Uint8Array,
): boolean {
  if (isSmall(key) || isSmall(signature.subarray(0, 32))) return false;
  const publicKey = createPublicKey({
    key: Buffer.concat([DER_START, key]),
    format: "der",
    type: "spki",
  });
  return verify(null, message, publicKey, signature);
}
