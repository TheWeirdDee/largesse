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
  funder: Keypair;
  commitmentKey: Keypair;
  to: string;
  deposit: bigint;
  waitLedgers: number;
}

export const channelArgs = (terms: ChannelTerms): xdr.ScVal[] => [
  sc.address(terms.token),
  sc.address(terms.funder.publicKey()),
  sc.bytes(terms.commitmentKey.rawPublicKey()),
  sc.address(terms.to),
  sc.i128(terms.deposit),
  sc.u32(terms.waitLedgers),
];

export async function openChannel(terms: ChannelTerms) {
  const opened = await deploy(terms.funder, wasmHash(artifact("channel")), channelArgs(terms));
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
