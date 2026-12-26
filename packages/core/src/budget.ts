import { Address, hash, nativeToScVal, Operation, StrKey, xdr } from "@stellar/stellar-sdk";
import { hexToBytes } from "./hex.js";

/** What a guest agrees to when a budget is opened. None of it can change afterwards. */
export interface BudgetTerms {
  token: string;
  /** The account that pays in, and the only one the rest can go back to. */
  funder: string;
  /** Raw ed25519 public key, in hex, of the key that signs the guest's totals. */
  commitmentKey: string;
  /** The party contract. */
  to: string;
  deposit: bigint;
  waitLedgers: number;
}

/** Deploys the channel contract and pays the deposit into it, in one operation. */
export function openBudget(
  terms: BudgetTerms,
  channelWasm: string,
  salt: Uint8Array,
): xdr.Operation {
  return Operation.createCustomContract({
    address: Address.fromString(terms.funder),
    wasmHash: hexToBytes(channelWasm),
    salt,
    constructorArgs: [
      Address.fromString(terms.token).toScVal(),
      Address.fromString(terms.funder).toScVal(),
      xdr.ScVal.scvBytes(hexToBytes(terms.commitmentKey)),
      Address.fromString(terms.to).toScVal(),
      nativeToScVal(terms.deposit, { type: "i128" }),
      xdr.ScVal.scvU32(terms.waitLedgers),
    ],
  });
}

/** Where a contract deployed by this account with this salt will live. Known before it exists. */
export function contractAddress(passphrase: string, deployer: string, salt: Uint8Array): string {
  const preimage = xdr.HashIdPreimage.envelopeTypeContractId(
    new xdr.HashIdPreimageContractId({
      networkId: hash(passphrase),
      contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(
        new xdr.ContractIdPreimageFromAddress({
          address: Address.fromString(deployer).toScAddress(),
          salt,
        }),
      ),
    }),
  );
  return StrKey.encodeContract(hash(preimage.toXDR()));
}
