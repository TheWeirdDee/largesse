import { createPublicKey, generateKeyPairSync, sign, verify } from "node:crypto";
import {
  Account,
  Address,
  Keypair,
  Operation,
  StrKey,
  scValToNative,
  TransactionBuilder,
  xdr,
} from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import {
  approvalChallenge,
  approve,
  approverOf,
  budgetApproval,
  bytesToHex,
  callApproval,
  contractAddress,
  hexToBytes,
  openBudget,
  openPasskeyAccount,
  opensOnlyFor,
  PASSKEY_NETWORK,
  rawSignature,
  readControl,
  readPasskeyHolder,
  WAIT_LEDGERS,
  withApproval,
} from "../src/index.js";

const PASSPHRASE = "Test SDF Network ; September 2015";
const contract = (n: number) => StrKey.encodeContract(new Uint8Array(32).fill(n));
const [TOKEN, ACCOUNT, PARTY] = [contract(1), contract(2), contract(3)];
const SALT = new Uint8Array(32).fill(4);
const TERMS = {
  token: TOKEN,
  funder: ACCOUNT,
  commitmentKey: "ab".repeat(32),
  to: PARTY,
  deposit: 500_000_000n,
  waitLedgers: WAIT_LEDGERS,
};
const CHANNEL = contractAddress(PASSPHRASE, ACCOUNT, SALT);
const open = (more: Partial<typeof TERMS> = {}) =>
  openBudget({ ...TERMS, ...more }, "cd".repeat(32), SALT);
const PASSKEY = { credentialId: "0102", publicKey: `04${"11".repeat(64)}` };

interface Call {
  contract: string;
  name: string;
  args: unknown[];
}
/** Every call an approval covers, the outermost first. The deployment itself has no name. */
function calls(invocation: xdr.SorobanAuthorizedInvocation): (Call | "deploy")[] {
  const { function: called, subInvocations } = invocation;
  const inner = subInvocations.flatMap(calls);
  if (called.type !== "sorobanAuthorizedFunctionTypeContractFn") return ["deploy", ...inner];
  const { contractAddress: at, functionName, args } = called.contractFn;
  const contract = Address.fromScAddress(at).toString();
  return [{ contract, name: String(functionName), args: args.map(scValToNative) }, ...inner];
}

describe("whose account a transaction opened", () => {
  const SPONSOR = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(9)).publicKey();
  const sent = (...operations: xdr.Operation[]) => {
    const options = { fee: "100", networkPassphrase: PASSPHRASE };
    const builder = new TransactionBuilder(new Account(SPONSOR, "1"), options).setTimeout(30);
    for (const operation of operations) builder.addOperation(operation);
    return builder.build().toEnvelope();
  };
  const honest = openPasskeyAccount(SPONSOR, PASSKEY, SALT);
  const OPENED = contractAddress(PASSPHRASE, SPONSOR, SALT);
  const mine = (envelope: xdr.TransactionEnvelope) =>
    opensOnlyFor(envelope, PASSPHRASE, OPENED, PASSKEY);
  /** What a dishonest server could send for the same address. */
  const opening = (wasm: string, args: (honest: xdr.ScVal[]) => xdr.ScVal[]) => {
    const { body } = honest;
    if (body.type !== "invokeHostFunction") throw new Error("Not a contract call");
    const { hostFunction } = body.invokeHostFunctionOp;
    if (hostFunction.type !== "hostFunctionTypeCreateContractV2") throw new Error("Not an opening");
    return Operation.createCustomContract({
      address: Address.fromString(SPONSOR),
      wasmHash: hexToBytes(wasm),
      salt: SALT,
      constructorArgs: args([...hostFunction.createContractV2.constructorArgs]),
    });
  };
  const { accountWasm } = PASSKEY_NETWORK;

  it("knows the one that gave the passkey the only key", () => {
    expect(mine(sent(honest))).toBe(true);
    expect(mine(sent(opening(accountWasm, (args) => args)))).toBe(true);
  });

  it("isn't fooled by a second key, a policy or other code", () => {
    const server = xdr.ScVal.scvVec([
      xdr.ScVal.scvSymbol("Delegated"),
      Address.fromString(SPONSOR).toScVal(),
    ]);
    const policy = new xdr.ScMapEntry({
      key: Address.fromString(contract(8)).toScVal(),
      val: xdr.ScVal.scvVoid(),
    });
    const none = xdr.ScVal.scvMap([]);
    const policies = xdr.ScVal.scvMap([policy]);
    const signers = (own: xdr.ScVal | undefined) => (own?.type === "scvVec" && own.vec) || [];
    const both = (own: xdr.ScVal | undefined) => xdr.ScVal.scvVec([...signers(own), server]);
    expect(mine(sent(opening(accountWasm, ([own]) => [both(own), none])))).toBe(false);
    expect(mine(sent(opening(accountWasm, () => [xdr.ScVal.scvVec([server]), none])))).toBe(false);
    expect(mine(sent(opening(accountWasm, ([own]) => [own ?? none, policies])))).toBe(false);
    expect(mine(sent(opening("cd".repeat(32), (args) => args)))).toBe(false);
  });

  it("isn't fooled by somebody else's account", () => {
    const other = { ...PASSKEY, credentialId: "0103" };
    expect(mine(sent(openPasskeyAccount(SPONSOR, other, SALT)))).toBe(false);
  });

  it("tells a transaction that opened it otherwise from one that did something else", () => {
    // Its opening may be forgotten by now. What came later says nothing about it.
    expect(mine(sent(openPasskeyAccount(SPONSOR, PASSKEY, new Uint8Array(32))))).toBe(null);
    expect(mine(sent(open()))).toBe(null);
    expect(mine(sent(Operation.bumpSequence({ bumpTo: "5" })))).toBe(null);
    const call = { contract: OPENED, function: "add_signer", args: [] };
    expect(mine(sent(Operation.invokeContractFunction(call)))).toBe(null);
  });
});

describe("who can act for an account now", () => {
  const { accountWasm, verifier } = PASSKEY_NETWORK;
  const u32 = (value: number) => xdr.ScVal.scvU32(value);
  const symbol = (name: string) => xdr.ScVal.scvSymbol(name);
  const struct = (fields: Record<string, xdr.ScVal>) =>
    xdr.ScVal.scvMap(
      Object.entries(fields).map(([name, val]) => new xdr.ScMapEntry({ key: symbol(name), val })),
    );
  const external = ({ publicKey, credentialId }: typeof PASSKEY, by: string = verifier) =>
    xdr.ScVal.scvVec([
      symbol("External"),
      Address.fromString(by).toScVal(),
      xdr.ScVal.scvBytes(hexToBytes(publicKey + credentialId)),
    ]);
  const delegated = xdr.ScVal.scvVec([symbol("Delegated"), Address.fromString(PARTY).toScVal()]);
  const instance = (wasm: string, rules: number) =>
    xdr.ScVal.scvContractInstance(
      new xdr.ScContractInstance({
        executable: xdr.ContractExecutable.contractExecutableWasm(hexToBytes(wasm)),
        storage: [
          new xdr.ScMapEntry({ key: xdr.ScVal.scvVec([symbol("Count")]), val: u32(rules) }),
        ],
      }),
    );
  /** An account as it lies on the ledger, with as little in it as the real ones have. */
  const control = ({
    wasm = accountWasm as string,
    rules = 1,
    signers = [external(PASSKEY)],
    named = signers.length,
    rule = {},
  }: {
    wasm?: string;
    rules?: number;
    signers?: xdr.ScVal[];
    named?: number;
    rule?: Record<string, xdr.ScVal>;
  } = {}) => {
    const stored = new Map<string, xdr.ScVal>([
      [xdr.ScVal.scvLedgerKeyContractInstance().toXDR("base64"), instance(wasm, rules)],
      [
        xdr.ScVal.scvVec([symbol("ContextRuleData"), u32(0)]).toXDR("base64"),
        struct({
          context_type: xdr.ScVal.scvVec([symbol("Default")]),
          name: xdr.ScVal.scvString("multisig"),
          policy_ids: xdr.ScVal.scvVec([]),
          signer_ids: xdr.ScVal.scvVec(Array.from({ length: named }, (_, i) => u32(i))),
          valid_until: xdr.ScVal.scvVoid(),
          ...rule,
        }),
      ],
      ...signers.map(
        (signer, i) =>
          [
            xdr.ScVal.scvVec([symbol("SignerData"), u32(i)]).toXDR("base64"),
            struct({ count: u32(1), signer }),
          ] as const,
      ),
    ]);
    const getLedgerEntries = async (...keys: xdr.LedgerKey[]) => ({
      latestLedger: 7,
      entries: keys.flatMap((key) => {
        if (key.type !== "contractData") return [];
        const val = stored.get(key.contractData.key.toXDR("base64"));
        if (!val) return [];
        const data = new xdr.ContractDataEntry({
          ext: xdr.ExtensionPoint.v0(),
          contract: key.contractData.contract,
          key: key.contractData.key,
          durability: key.contractData.durability,
          val,
        });
        return [{ key, val: xdr.LedgerEntryData.contractData(data) }];
      }),
    });
    return readControl({ getLedgerEntries }, ACCOUNT);
  };

  it("is one passkey, for an account as we open them", async () => {
    expect(await control()).toEqual({ passkeys: [PASSKEY], isAlone: true });
  });

  it.each<[string, Parameters<typeof control>[0]]>([
    [
      "a second passkey",
      { signers: [external(PASSKEY), external({ ...PASSKEY, credentialId: "03" })] },
    ],
    ["another account as a signer", { signers: [external(PASSKEY), delegated] }],
    ["a second rule", { rules: 2 }],
    ["a policy", { rule: { policy_ids: xdr.ScVal.scvVec([u32(0)]) } }],
    ["a rule that runs out", { rule: { valid_until: u32(9) } }],
    ["other code", { wasm: "cd".repeat(32) }],
    [
      "a rule for one contract only",
      {
        rule: {
          context_type: xdr.ScVal.scvVec([
            symbol("CallContract"),
            Address.fromString(TOKEN).toScVal(),
          ]),
        },
      },
    ],
  ])("isn't the passkey alone with %s", async (_, more) => {
    const seen = await control(more);
    expect(seen?.isAlone).toBe(false);
    // Its owner is still known, and can take out what is in there.
    expect(seen?.passkeys).toContainEqual(PASSKEY);
  });

  it("isn't a passkey that somebody else's code checks", async () => {
    const seen = await control({ signers: [external(PASSKEY, contract(9))] });
    expect(seen).toEqual({ passkeys: [], isAlone: false });
  });

  it("is unknown when the ledger shows only a part of it", async () => {
    expect(await control({ named: 2 })).toBe(null);
    expect(
      await readControl(
        { getLedgerEntries: async () => ({ entries: [], latestLedger: 7 }) },
        ACCOUNT,
      ),
    ).toBe(null);
  });
});

describe("what a passkey approves", () => {
  it("covers opening the budget and paying exactly the deposit into it", () => {
    const entry = budgetApproval(TERMS, open(), CHANNEL);
    expect(approverOf(entry)).toBe(ACCOUNT);
    expect(calls(entry.rootInvocation)).toEqual([
      "deploy",
      {
        contract: CHANNEL,
        name: "__constructor",
        args: [TOKEN, ACCOUNT, hexToBytes(TERMS.commitmentKey), PARTY, 500_000_000n, WAIT_LEDGERS],
      },
      { contract: TOKEN, name: "transfer", args: [ACCOUNT, CHANNEL, 500_000_000n] },
    ]);
  });

  it("is something else as soon as anything about it changes", () => {
    const entry = budgetApproval(TERMS, open(), CHANNEL);
    const again = xdr.SorobanAuthorizationEntry.fromXDR(entry.toXDR());
    const challenge = bytesToHex(approvalChallenge(PASSPHRASE, entry, 100));
    expect(bytesToHex(approvalChallenge(PASSPHRASE, again, 100))).toBe(challenge);

    const others = [
      approvalChallenge(PASSPHRASE, entry, 101),
      approvalChallenge("Public Global Stellar Network ; September 2015", entry, 100),
      // The same terms once more still count as another approval, so none can be used twice.
      approvalChallenge(PASSPHRASE, budgetApproval(TERMS, open(), CHANNEL), 100),
      ...[
        { deposit: 500_000_001n },
        { to: TOKEN },
        { waitLedgers: 1 },
        { commitmentKey: "ac".repeat(32) },
        { funder: PARTY },
      ].map((change) =>
        approvalChallenge(
          PASSPHRASE,
          budgetApproval({ ...TERMS, ...change }, open(change), CHANNEL),
          100,
        ),
      ),
    ].map(bytesToHex);
    expect(new Set([challenge, ...others]).size).toBe(others.length + 1);
  });

  it("goes along with the call it was given for, with a rule for each call in it", () => {
    const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const wanted = budgetApproval(TERMS, open(), CHANNEL);
    const signature = sign("sha256", new Uint8Array(32), privateKey);
    const proof = { authenticatorData: hexToBytes("aa"), clientData: hexToBytes("bb"), signature };
    const entry = approve(wanted, 100, PASSKEY, proof);
    expect(entry.rootInvocation.toXDR()).toEqual(wanted.rootInvocation.toXDR());
    if (entry.credentials.type !== "sorobanCredentialsAddressV2") throw new Error("Not an account");
    const { signatureExpirationLedger, signature: given } = entry.credentials.addressV2;
    expect(signatureExpirationLedger).toBe(100);
    expect(scValToNative(given).context_rule_ids).toEqual([0, 0, 0]);

    const { body } = withApproval(open(), entry);
    if (body.type !== "invokeHostFunction") throw new Error("Not a contract call");
    expect(body.invokeHostFunctionOp.auth.map((one) => one.toXDR("hex"))).toEqual([
      entry.toXDR("hex"),
    ]);
  });

  it("refuses to approve an opening as a plain call", () => {
    expect(() => callApproval(ACCOUNT, open())).toThrow(TypeError);
  });
});

describe("a passkey's signature", () => {
  it("becomes 64 bytes in the lower half that still verify", () => {
    const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const half = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n / 2n;
    for (let i = 0; i < 200; i++) {
      const message = new Uint8Array(32).fill(i);
      const raw = rawSignature(sign("sha256", message, privateKey));
      expect(raw.length).toBe(64);
      expect(BigInt(`0x${bytesToHex(raw.subarray(32))}`) <= half).toBe(true);
      const key = {
        key: createPublicKey(publicKey.export({ type: "spki", format: "pem" })),
        dsaEncoding: "ieee-p1363" as const,
      };
      expect(verify("sha256", message, key, raw)).toBe(true);
    }
  });

  it.each([
    ["nothing", ""],
    ["no sequence", "3106020101020101"],
    ["a wrong length", "3007020101020101"],
    ["a missing second number", "3003020101"],
    ["a zero", "3006020100020101"],
    ["a negative number", "3006020181020101"],
    ["something after it", "300802010102010100ff"],
    ["a number that isn't one", "3006020101030101"],
    ["a number that runs over the end", "3006020101020501"],
    ["a number past the curve's order", `3026020101022100${"ff".repeat(32)}`],
  ])("is refused when there is %s", (_, der) => {
    expect(() => rawSignature(hexToBytes(der))).toThrow(RangeError);
  });
});

describe("a passkey's account on the ledger", () => {
  const instance = (wasm: string) =>
    entry(
      xdr.ScVal.scvLedgerKeyContractInstance(),
      xdr.ScVal.scvContractInstance(
        new xdr.ScContractInstance({
          executable: xdr.ContractExecutable.contractExecutableWasm(hexToBytes(wasm)),
          storage: null,
        }),
      ),
    );
  const balance = entry(
    xdr.ScVal.scvVec([]),
    xdr.ScVal.scvMap([
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol("amount"),
        val: xdr.ScVal.scvI128(new xdr.Int128Parts({ hi: 0n, lo: 2_500_000_000n })),
      }),
    ]),
  );
  function entry(key: xdr.ScVal, val: xdr.ScVal) {
    return {
      key: xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: new Uint8Array(32) })),
      val: xdr.LedgerEntryData.contractData(
        new xdr.ContractDataEntry({
          ext: xdr.ExtensionPoint.v0(),
          contract: Address.fromString(ACCOUNT).toScAddress(),
          key,
          durability: xdr.ContractDataDurability.persistent,
          val,
        }),
      ),
    };
  }
  const read = (entries: ReturnType<typeof entry>[]) =>
    readPasskeyHolder(
      { getLedgerEntries: async () => ({ entries, latestLedger: 1 }) },
      ACCOUNT,
      TOKEN,
    );

  it("can take dollars as soon as it's there", async () => {
    const ours = instance(PASSKEY_NETWORK.accountWasm);
    expect(await read([ours])).toMatchObject({ state: "ready", exists: true, dollars: 0n });
    expect(await read([ours, balance])).toMatchObject({ dollars: 2_500_000_000n });
  });

  it("counts as missing when it's any other contract, or isn't there", async () => {
    const missing = { state: "missing", exists: false, dollars: null };
    expect(await read([instance("ee".repeat(32)), balance])).toMatchObject(missing);
    expect(await read([balance])).toMatchObject(missing);
    expect(await read([])).toMatchObject(missing);
  });
});
