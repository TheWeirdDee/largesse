import { Address, type Asset, Keypair, type rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import { bytesToHex } from "./hex.js";

/** A budget contract as Stellar has it now, read from the ledger and not from the contract's word. */
export interface Budget {
  channel: string;
  /** Hash of the code it runs, or null when it isn't a plain uploaded contract. */
  wasm: string | null;
  token: string;
  funder: string;
  commitmentKey: string;
  to: string;
  waitLedgers: number;
  withdrawn: bigint;
  /** The ledger from which the guest may take the rest back. Null until someone starts that. */
  closesAt: number | null;
  balance: bigint;
}

export interface BudgetReading {
  budgets: Map<string, Budget>;
  /** What each contract holds, budget or not. Missing when the ledger has no such entry. */
  balances: Map<string, bigint>;
  latestLedger: number;
}

type Reader = Pick<rpc.Server, "getLedgerEntries">;

/** The network returns at most 200 entries at a time, and each budget needs two. */
const PER_REQUEST = 100;

const contractData = (contract: string, key: xdr.ScVal) =>
  xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: Address.fromString(contract).toScAddress(),
      key,
      durability: xdr.ContractDataDurability.persistent,
    }),
  );

export const instanceKey = (contract: string): xdr.LedgerKey =>
  contractData(contract, xdr.ScVal.scvLedgerKeyContractInstance());

const balanceKey = (token: string, holder: string) =>
  contractData(
    token,
    xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Balance"), Address.fromString(holder).toScVal()]),
  );

/** Reads contracts that hold one token. Those that aren't budgets only show up in `balances`. */
export async function readBudgets(
  server: Reader,
  token: string,
  contracts: string[],
): Promise<BudgetReading> {
  const budgets = new Map<string, Budget>();
  const balances = new Map<string, bigint>();
  let latestLedger = 0;
  for (let start = 0; start < contracts.length; start += PER_REQUEST) {
    const group = contracts.slice(start, start + PER_REQUEST);
    const reply = await server.getLedgerEntries(
      ...group.map(instanceKey),
      ...group.map((channel) => balanceKey(token, channel)),
    );
    // The oldest of the answers is the one the whole reading can be trusted for.
    latestLedger = start === 0 ? reply.latestLedger : Math.min(latestLedger, reply.latestLedger);
    for (const { val } of reply.entries) {
      if (val.type !== "contractData") continue;
      const { contract, key, val: value } = val.contractData;
      if (value.type === "scvContractInstance") {
        const channel = Address.fromScAddress(contract).toString();
        const budget = budgetFrom(channel, value.instance);
        if (budget) budgets.set(channel, budget);
      } else {
        balances.set(String(scValToNative(key)[1]), BigInt(scValToNative(value).amount));
      }
    }
    for (const channel of group) {
      const budget = budgets.get(channel);
      if (budget) budget.balance = balances.get(channel) ?? 0n;
    }
  }
  return { budgets, balances, latestLedger };
}

function budgetFrom(channel: string, instance: xdr.ScContractInstance): Budget | null {
  const stored = new Map<string, unknown>();
  for (const { key, val } of instance.storage ?? []) {
    const name: unknown = scValToNative(key);
    if (Array.isArray(name) && name.length === 1) stored.set(String(name[0]), scValToNative(val));
  }
  const key = stored.get("CommitmentKey");
  const wait = stored.get("RefundWaitingPeriod");
  const withdrawn = stored.get("WithdrawnAmount") ?? 0n;
  const closesAt = stored.get("CloseEffectiveAtLedger") ?? null;
  const [token, funder, to] = [stored.get("Token"), stored.get("From"), stored.get("To")];
  if (
    !(key instanceof Uint8Array) ||
    typeof wait !== "number" ||
    typeof withdrawn !== "bigint" ||
    (closesAt !== null && typeof closesAt !== "number") ||
    typeof token !== "string" ||
    typeof funder !== "string" ||
    typeof to !== "string"
  ) {
    return null;
  }
  const { executable } = instance;
  return {
    channel,
    wasm:
      executable.type === "contractExecutableWasm" ? bytesToHex(executable.wasmHash.toXDR()) : null,
    token,
    funder,
    commitmentKey: bytesToHex(key),
    to,
    waitLedgers: wait,
    withdrawn,
    closesAt,
    balance: 0n,
  };
}

export interface Holder {
  exists: boolean;
  /** Null when the account hasn't added the asset, or isn't allowed to hold it. */
  dollars: bigint | null;
}

const AUTHORIZED = 1;

export async function readHolder(server: Reader, address: string, asset: Asset): Promise<Holder> {
  const accountId = Keypair.fromPublicKey(address).xdrAccountId();
  const { entries } = await server.getLedgerEntries(
    xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId })),
    xdr.LedgerKey.trustline(
      new xdr.LedgerKeyTrustLine({ accountId, asset: asset.toTrustLineXdrObject() }),
    ),
  );
  const holder: Holder = { exists: false, dollars: null };
  for (const { val } of entries) {
    if (val.type === "account") holder.exists = true;
    if (val.type === "trustline" && (val.value.flags & AUTHORIZED) !== 0) {
      holder.dollars = val.value.balance;
    }
  }
  return holder;
}
