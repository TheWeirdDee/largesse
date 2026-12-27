import { Address, type Asset, Keypair, type rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import { bytesToHex } from "./hex.js";
import { PASSKEY_NETWORK } from "./passkey.js";
import { type AccountState, FEES } from "./wire.js";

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

const codeOf = ({ executable }: xdr.ScContractInstance): string | null =>
  executable.type === "contractExecutableWasm" ? bytesToHex(executable.wasmHash.toXDR()) : null;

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
  return {
    channel,
    wasm: codeOf(instance),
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
  state: AccountState;
  exists: boolean;
  /** Null when the account hasn't added the asset, or isn't allowed to hold it. */
  dollars: bigint | null;
  /** What it can still spend, above what the network makes it keep. In the smallest unit. */
  lumens: bigint;
}

const AUTHORIZED = 1;
/** The network makes an account keep this for itself twice, and once for everything it holds. */
const BASE_RESERVE = 5_000_000n;

/** Why an account can or can't take the asset right now, from the ledger alone. */
export async function readHolder(server: Reader, address: string, asset: Asset): Promise<Holder> {
  const accountId = Keypair.fromPublicKey(address).xdrAccountId();
  const { entries } = await server.getLedgerEntries(
    xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId })),
    xdr.LedgerKey.trustline(
      new xdr.LedgerKeyTrustLine({ accountId, asset: asset.toTrustLineXdrObject() }),
    ),
  );
  const holder: Holder = { state: "missing", exists: false, dollars: null, lumens: 0n };
  let refused = false;
  for (const { val } of entries) {
    if (val.type === "account") {
      holder.exists = true;
      holder.lumens = spendable(val.account);
    } else if (val.type === "trustline") {
      if ((val.value.flags & AUTHORIZED) === 0) refused = true;
      else holder.dollars = val.value.balance;
    }
  }
  // The issuer can pay itself any amount and has nothing to show for it, so it's nobody's wallet.
  if (address === asset.getIssuer()) holder.state = "issuer";
  else if (!holder.exists) holder.state = "missing";
  else if (holder.dollars !== null) holder.state = "ready";
  else if (refused) holder.state = "unauthorized";
  else holder.state = holder.lumens < BASE_RESERVE + FEES ? "poor" : "noTrustline";
  return holder;
}

/**
 * The same for an account that belongs to a passkey. It needs no trustline and pays no fees. Any
 * other contract counts as missing: money sent to one might never come out again.
 */
export async function readPasskeyHolder(
  server: Reader,
  address: string,
  token: string,
): Promise<Holder> {
  const { entries } = await server.getLedgerEntries(
    instanceKey(address),
    balanceKey(token, address),
  );
  let isOurs = false;
  let dollars = 0n;
  for (const { val } of entries) {
    if (val.type !== "contractData") continue;
    const { val: value } = val.contractData;
    if (value.type !== "scvContractInstance") dollars = BigInt(scValToNative(value).amount);
    else isOurs = codeOf(value.instance) === PASSKEY_NETWORK.accountWasm;
  }
  if (!isOurs) return { state: "missing", exists: false, dollars: null, lumens: 0n };
  return { state: "ready", exists: true, dollars, lumens: 0n };
}

function spendable({ balance, numSubEntries, ext }: xdr.AccountEntry): bigint {
  const more = ext.type === "v1" ? ext.v1 : null;
  const sponsors = more?.ext.type === "v2" ? more.ext.v2 : null;
  const kept = 2 + numSubEntries + (sponsors?.numSponsoring ?? 0) - (sponsors?.numSponsored ?? 0);
  const left = balance - (more?.liabilities.selling ?? 0n) - BigInt(kept) * BASE_RESERVE;
  return left > 0n ? left : 0n;
}
