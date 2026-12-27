import { readFileSync } from "node:fs";
import { Keypair, Networks, StrKey } from "@stellar/stellar-sdk";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  bytesToHex,
  commitmentBytes,
  hexToBytes,
  MAX_UNITS,
  signCommitment,
} from "../src/index.js";
import { verifyCommitment, verifyStrictly } from "../src/verify.js";

const channel = StrKey.encodeContract(new Uint8Array(32).fill(7));
const otherChannel = StrKey.encodeContract(new Uint8Array(32).fill(8));
const key = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(1));
const publicKey = bytesToHex(key.rawPublicKey());
const amount = fc.bigInt({ min: 0n, max: MAX_UNITS });

describe("commitments", () => {
  it("verifies what it signs, including zero", () => {
    fc.assert(
      fc.property(fc.oneof(fc.constant(0n), amount), (cumulative) => {
        const sig = signCommitment(key, Networks.TESTNET, channel, cumulative);
        expect(verifyCommitment(publicKey, Networks.TESTNET, channel, cumulative, sig)).toBe(true);
      }),
    );
  });

  it("does not accept a signature for a different amount", () => {
    fc.assert(
      fc.property(amount, amount, (signed, claimed) => {
        fc.pre(signed !== claimed);
        const sig = signCommitment(key, Networks.TESTNET, channel, signed);
        expect(verifyCommitment(publicKey, Networks.TESTNET, channel, claimed, sig)).toBe(false);
      }),
    );
  });

  it("binds the signature to the channel, the network and the key", () => {
    const sig = signCommitment(key, Networks.TESTNET, channel, 5n);
    const stranger = bytesToHex(Keypair.random().rawPublicKey());
    expect(verifyCommitment(publicKey, Networks.TESTNET, otherChannel, 5n, sig)).toBe(false);
    expect(verifyCommitment(publicKey, Networks.PUBLIC, channel, 5n, sig)).toBe(false);
    expect(verifyCommitment(stranger, Networks.TESTNET, channel, 5n, sig)).toBe(false);
  });

  it("rejects malformed keys and signatures without throwing", () => {
    expect(verifyCommitment("zz", Networks.TESTNET, channel, 5n, new Uint8Array(64))).toBe(false);
    expect(verifyCommitment(publicKey, Networks.TESTNET, channel, 5n, new Uint8Array(63))).toBe(
      false,
    );
  });

  // contracts/party/src/test.rs puts the same file to the network's own code.
  const vectors = readFileSync(new URL("signatures.txt", import.meta.url), "utf8")
    .trim()
    .split("\n")
    .map((line) => line.split(" "));
  it.each(vectors)("is as strict as the network: %s %s", (verdict, _, ...parts) => {
    const [by = new Uint8Array(), message = new Uint8Array(), signature = new Uint8Array()] =
      parts.map(hexToBytes);
    expect(verifyStrictly(by, message, signature)).toBe(verdict === "accepted");
  });

  it("refuses to build bytes for bad input", () => {
    expect(() => commitmentBytes(Networks.TESTNET, key.publicKey(), 1n)).toThrow(
      "contract address",
    );
    expect(() => commitmentBytes(Networks.TESTNET, channel, -1n)).toThrow("negative");
  });

  it("round trips hex", () => {
    fc.assert(
      fc.property(fc.uint8Array(), (bytes) => {
        expect(hexToBytes(bytesToHex(bytes))).toEqual(bytes);
      }),
    );
    expect(() => hexToBytes("ABC")).toThrow("hex");
  });
});
