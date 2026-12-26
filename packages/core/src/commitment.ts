import { Address, hash, Keypair, nativeToScVal, StrKey, xdr } from "@stellar/stellar-sdk";
import { hexToBytes } from "./hex.js";
import { assertUnits } from "./money.js";

/** Domain separator fixed by the channel contract. */
const DOMAIN = "chancmmt";
const SIGNATURE_BYTES = 64;
const KEY_HEX = /^[0-9a-f]{64}$/;

export class CommitmentError extends Error {
  override readonly name = "CommitmentError";
}

/**
 * Builds the exact bytes the channel contract verifies: an XDR ScVal map with the keys
 * amount, channel, domain and network in sorted order. The contract's own
 * `prepare_commitment` is the reference for this layout.
 */
export function commitmentBytes(
  networkPassphrase: string,
  channelId: string,
  cumulative: bigint,
): Uint8Array {
  assertUnits(cumulative);
  if (!StrKey.isValidContract(channelId)) {
    throw new CommitmentError("Channel is not a contract address");
  }
  const entry = (key: string, val: xdr.ScVal) =>
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(key), val });
  return xdr.ScVal.scvMap([
    entry("amount", nativeToScVal(cumulative, { type: "i128" })),
    entry("channel", Address.fromString(channelId).toScVal()),
    entry("domain", xdr.ScVal.scvSymbol(DOMAIN)),
    entry("network", xdr.ScVal.scvBytes(hash(networkPassphrase))),
  ]).toXDR();
}

export function signCommitment(
  key: Keypair,
  networkPassphrase: string,
  channelId: string,
  cumulative: bigint,
): Uint8Array {
  return key.sign(commitmentBytes(networkPassphrase, channelId, cumulative));
}

/** `commitmentKey` is the raw 32 byte ed25519 public key as lowercase hex. */
export function verifyCommitment(
  commitmentKey: string,
  networkPassphrase: string,
  channelId: string,
  cumulative: bigint,
  signature: Uint8Array,
): boolean {
  if (!KEY_HEX.test(commitmentKey) || signature.length !== SIGNATURE_BYTES) return false;
  const key = Keypair.fromPublicKey(StrKey.encodeEd25519PublicKey(hexToBytes(commitmentKey)));
  return key.verify(commitmentBytes(networkPassphrase, channelId, cumulative), signature);
}
