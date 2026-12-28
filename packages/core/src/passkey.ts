/**
 * An account that is opened and used with a passkey, so nobody needs a wallet. It is a contract on
 * Stellar: OpenZeppelin's smart account, holding one signer, which is the passkey. Its dollars need
 * no trustline and it never holds lumens, so somebody else has to pay the network's fees.
 */
import {
  Address,
  buildAuthorizationEntryPreimage,
  hash,
  nativeToScVal,
  Operation,
  xdr,
} from "@stellar/stellar-sdk";
import { type BudgetTerms, contractAddress } from "./budget.js";
import { bytesToHex, hexToBytes } from "./hex.js";

/** Code that Stellar's own Smart Account Kit put on testnet. We deployed neither of them. */
export const PASSKEY_NETWORK = {
  accountWasm: "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1",
  verifier: "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F",
} as const;

/** The public half. The private half never leaves the phone, laptop or password manager. */
export interface Passkey {
  /** What the browser finds the passkey by, in hex. */
  credentialId: string;
  /** An uncompressed P-256 point: 65 bytes in hex. */
  publicKey: string;
}

/** What a browser hands back when somebody approves with a passkey. */
export interface Approval {
  authenticatorData: Uint8Array;
  clientData: Uint8Array;
  /** As the browser gives it, in DER. */
  signature: Uint8Array;
}

export const PUBLIC_KEY_BYTES = 65;
/** The only rule a new account has: whoever holds the passkey may do anything. */
export const OWNER_RULE = 0;

const callsIn = (invocation: xdr.SorobanAuthorizedInvocation): number =>
  invocation.subInvocations.reduce((sum, inner) => sum + callsIn(inner), 1);

/** The account wants to hear for every single call which of its rules allows it. */
const rulesFor = ({ rootInvocation }: xdr.SorobanAuthorizationEntry) =>
  xdr.ScVal.scvVec(
    Array.from({ length: callsIn(rootInvocation) }, () => xdr.ScVal.scvU32(OWNER_RULE)),
  );

const symbol = (name: string) => xdr.ScVal.scvSymbol(name);
const struct = (fields: Record<string, xdr.ScVal>) =>
  xdr.ScVal.scvMap(
    Object.entries(fields).map(([name, val]) => new xdr.ScMapEntry({ key: symbol(name), val })),
  );

const signerOf = ({ publicKey, credentialId }: Passkey) =>
  xdr.ScVal.scvVec([
    symbol("External"),
    Address.fromString(PASSKEY_NETWORK.verifier).toScVal(),
    xdr.ScVal.scvBytes(hexToBytes(publicKey + credentialId)),
  ]);

/** Puts the account on the ledger. It belongs to the passkey from its first moment. */
export function openPasskeyAccount(
  deployer: string,
  passkey: Passkey,
  salt: Uint8Array,
): xdr.Operation {
  return Operation.createCustomContract({
    address: Address.fromString(deployer),
    wasmHash: hexToBytes(PASSKEY_NETWORK.accountWasm),
    salt,
    constructorArgs: [xdr.ScVal.scvVec([signerOf(passkey)]), xdr.ScVal.scvMap([])],
  });
}

const hostFunctionOf = ({ body }: xdr.Operation): xdr.HostFunction => {
  if (body.type !== "invokeHostFunction") throw new TypeError("Not a contract call");
  return body.invokeHostFunctionOp.hostFunction;
};

/**
 * Whether a transaction opened this account for the passkey and nobody else: with the code we know,
 * one signer and no policy. False when it opened the account in any other way, and null when it did
 * something else. An address can only be opened once. So after a true one that went through, whoever
 * sent it can't have given themselves a key to the account as well.
 */
export function opensOnlyFor(
  envelope: xdr.TransactionEnvelope,
  passphrase: string,
  account: string,
  passkey: Passkey,
): boolean | null {
  if (envelope.type !== "envelopeTypeTx") return null;
  // A transaction that calls a contract does nothing besides.
  const operation = envelope.v1.tx.operations[0];
  if (operation?.body.type !== "invokeHostFunction") return null;
  const sent = hostFunctionOf(operation);
  if (sent.type !== "hostFunctionTypeCreateContractV2") return null;
  const { contractIdPreimage: from } = sent.createContractV2;
  if (from.type !== "contractIdPreimageFromAddress") return null;
  const deployer = Address.fromScAddress(from.fromAddress.address).toString();
  const salt = from.fromAddress.salt.toXDR();
  if (contractAddress(passphrase, deployer, salt) !== account) return null;
  const wanted = hostFunctionOf(openPasskeyAccount(deployer, passkey, salt));
  return sent.toXDR("base64") === wanted.toXDR("base64");
}

const call = (contract: string, name: string, args: xdr.ScVal[]) =>
  xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
    new xdr.InvokeContractArgs({
      contractAddress: Address.fromString(contract).toScAddress(),
      functionName: name,
      args,
    }),
  );

function unapproved(
  account: string,
  rootInvocation: xdr.SorobanAuthorizedInvocation,
): xdr.SorobanAuthorizationEntry {
  const random = crypto.getRandomValues(new BigInt64Array(1))[0] ?? 0n;
  return new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddressV2(
      new xdr.SorobanAddressCredentials({
        address: Address.fromString(account).toScAddress(),
        nonce: random,
        signatureExpirationLedger: 0,
        signature: xdr.ScVal.scvVoid(),
      }),
    ),
    rootInvocation,
  });
}

/**
 * What a guest has to approve to open a budget: deploying it, and paying exactly the deposit into
 * it. A passkey can't show what it signs, so this is made from the guest's own choices. Asking a
 * server what to sign would let that server slip something else in.
 */
export function budgetApproval(
  { token, funder, deposit }: BudgetTerms,
  operation: xdr.Operation,
  channel: string,
): xdr.SorobanAuthorizationEntry {
  const deploy = hostFunctionOf(operation);
  if (deploy.type !== "hostFunctionTypeCreateContractV2") throw new TypeError("Not an opening");
  const { createContractV2: created } = deploy;
  const pay = new xdr.SorobanAuthorizedInvocation({
    function: call(token, "transfer", [
      Address.fromString(funder).toScVal(),
      Address.fromString(channel).toScVal(),
      nativeToScVal(deposit, { type: "i128" }),
    ]),
    subInvocations: [],
  });
  const start = new xdr.SorobanAuthorizedInvocation({
    function: call(channel, "__constructor", created.constructorArgs),
    subInvocations: [pay],
  });
  return unapproved(
    funder,
    new xdr.SorobanAuthorizedInvocation({
      function:
        xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeCreateContractV2HostFn(created),
      subInvocations: [start],
    }),
  );
}

/** What an account has to approve for one plain call, such as taking a budget back. */
export function callApproval(
  account: string,
  operation: xdr.Operation,
): xdr.SorobanAuthorizationEntry {
  const invoked = hostFunctionOf(operation);
  if (invoked.type !== "hostFunctionTypeInvokeContract") throw new TypeError("Not a plain call");
  return unapproved(
    account,
    new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
        invoked.invokeContract,
      ),
      subInvocations: [],
    }),
  );
}

/** The same call with an approval in it. Anybody may send it, and pay for it. */
export const withApproval = (
  operation: xdr.Operation,
  approval: xdr.SorobanAuthorizationEntry,
): xdr.Operation =>
  Operation.invokeHostFunction({ func: hostFunctionOf(operation), auth: [approval] });

const credentialsOf = ({ credentials }: xdr.SorobanAuthorizationEntry) => {
  if (credentials.type === "sorobanCredentialsAddress") return credentials.address;
  if (credentials.type === "sorobanCredentialsAddressV2") return credentials.addressV2;
  return null;
};

/** Whose signature an authorization asks for. Null when the sender of the transaction gives it. */
export function approverOf(entry: xdr.SorobanAuthorizationEntry): string | null {
  const wanted = credentialsOf(entry);
  return wanted && Address.fromScAddress(wanted.address).toString();
}

function replaceCredentials(
  entry: xdr.SorobanAuthorizationEntry,
  signatureExpirationLedger: number,
  signature: xdr.ScVal,
): xdr.SorobanAuthorizationEntry {
  const wanted = credentialsOf(entry);
  if (!wanted) throw new TypeError("Nobody's approval is needed");
  const { address, nonce } = wanted;
  const next = new xdr.SorobanAddressCredentials({
    address,
    nonce,
    signatureExpirationLedger,
    signature,
  });
  return new xdr.SorobanAuthorizationEntry({
    credentials:
      entry.credentials.type === "sorobanCredentialsAddressV2"
        ? xdr.SorobanCredentials.sorobanCredentialsAddressV2(next)
        : xdr.SorobanCredentials.sorobanCredentialsAddress(next),
    rootInvocation: entry.rootInvocation,
  });
}

/**
 * The 32 bytes a passkey approves. They cover the exact calls, the account, the network and the
 * ledger after which the approval is worthless, so whoever sends it can't change any of them.
 */
export function approvalChallenge(
  passphrase: string,
  entry: xdr.SorobanAuthorizationEntry,
  untilLedger: number,
): Uint8Array {
  const account = approverOf(entry);
  if (account === null) throw new TypeError("Nobody's approval is needed");
  const payload = hash(buildAuthorizationEntryPreimage(entry, untilLedger, passphrase).toXDR());
  const digest = struct({
    account: Address.fromString(account).toScVal(),
    context_rule_ids: rulesFor(entry),
    signature_payload: xdr.ScVal.scvBytes(payload),
  });
  return hash(digest.toXDR());
}

/** Puts a passkey's approval into the authorization it was given for. */
export function approve(
  entry: xdr.SorobanAuthorizationEntry,
  untilLedger: number,
  passkey: Passkey,
  { authenticatorData, clientData, signature }: Approval,
): xdr.SorobanAuthorizationEntry {
  const proof = struct({
    authenticator_data: xdr.ScVal.scvBytes(authenticatorData),
    client_data: xdr.ScVal.scvBytes(clientData),
    signature: xdr.ScVal.scvBytes(rawSignature(signature)),
  });
  return replaceCredentials(
    entry,
    untilLedger,
    struct({
      context_rule_ids: rulesFor(entry),
      signers: xdr.ScVal.scvMap([
        new xdr.ScMapEntry({
          key: signerOf(passkey),
          val: xdr.ScVal.scvBytes(proof.toXDR()),
        }),
      ]),
    }),
  );
}

const ORDER = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
const NUMBER_BYTES = 32;

/**
 * Browsers give a P-256 signature as two DER numbers. The network wants them as 64 plain bytes, and
 * the second one in the lower half, where either half is as valid.
 */
export function rawSignature(der: Uint8Array): Uint8Array {
  const fail = () => new RangeError("Not a P-256 signature");
  if (der[0] !== 0x30 || der[1] !== der.length - 2) throw fail();
  let at = 2;
  const number = (): bigint => {
    const length = der[at + 1] ?? 0;
    const bytes = der.subarray(at + 2, at + 2 + length);
    if (der[at] !== 0x02 || length === 0 || bytes.length !== length) throw fail();
    at += 2 + length;
    const value = BigInt(`0x${bytesToHex(bytes)}`);
    if ((bytes[0] ?? 0) >= 0x80 || value === 0n || value >= ORDER) throw fail();
    return value;
  };
  const r = number();
  const s = number();
  if (at !== der.length) throw fail();
  const hex = (value: bigint) => value.toString(16).padStart(2 * NUMBER_BYTES, "0");
  return hexToBytes(hex(r) + hex(s > ORDER / 2n ? ORDER - s : s));
}
