import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { signCommitment } from "@largesse/core";
import { Address, hash, type Keypair, Operation, xdr } from "@stellar/stellar-sdk";
import { type Confirmed, PASSPHRASE, sc, submitContract } from "./stellar.js";

export const artifact = (name: "channel" | "party") =>
  readFileSync(new URL(`../../contracts/artifacts/${name}.wasm`, import.meta.url));

export const wasmHash = (wasm: Uint8Array) => hash(wasm);

export function uploadWasm(source: Keypair, wasm: Uint8Array): Promise<Confirmed> {
  return submitContract(source, Operation.uploadContractWasm({ wasm }));
}

export function deploy(
  source: Keypair,
  wasm: Uint8Array,
  constructorArgs: xdr.ScVal[],
): Promise<Confirmed> {
  return submitContract(
    source,
    Operation.createCustomContract({
      address: Address.fromString(source.publicKey()),
      wasmHash: wasm,
      salt: randomBytes(32),
      constructorArgs,
    }),
  );
}

export interface ChannelTerms {
  token: string;
  /** The guest's address. */
  funder: string;
  /** Raw ed25519 public key that signs the guest's commitments. */
  commitmentKey: Uint8Array;
  to: string;
  deposit: bigint;
  waitLedgers: number;
}

export const channelArgs = (terms: ChannelTerms): xdr.ScVal[] => [
  sc.address(terms.token),
  sc.address(terms.funder),
  sc.bytes(terms.commitmentKey),
  sc.address(terms.to),
  sc.i128(terms.deposit),
  sc.u32(terms.waitLedgers),
];

export async function openChannel(
  funder: Keypair,
  commitmentKey: Keypair,
  terms: Omit<ChannelTerms, "funder" | "commitmentKey">,
) {
  const args = channelArgs({
    ...terms,
    funder: funder.publicKey(),
    commitmentKey: commitmentKey.rawPublicKey(),
  });
  const opened = await deploy(funder, wasmHash(artifact("channel")), args);
  return { channel: String(opened.returnValue), opened };
}

export interface Settling {
  channel: string;
  amount: bigint;
  signature: Uint8Array;
}

export const commit = (key: Keypair, channel: string, amount: bigint): Settling => ({
  channel,
  amount,
  signature: signCommitment(key, PASSPHRASE, channel, amount),
});

/** The party contract's `Item`, as the sorted map a Soroban struct is encoded to. */
export const itemsArg = (items: Settling[]): xdr.ScVal =>
  xdr.ScVal.scvVec(
    items.map(({ channel, amount, signature }) =>
      xdr.ScVal.scvMap([
        new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("amount"), val: sc.i128(amount) }),
        new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("channel"), val: sc.address(channel) }),
        new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("signature"), val: sc.bytes(signature) }),
      ]),
    ),
  );
