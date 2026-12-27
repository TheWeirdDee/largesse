/**
 * Finds a party's contracts, budgets and transfers on public Stellar servers. It never talks to the
 * party server. Transfers are looked up twice: Stellar RPC finds them, and Horizon has to agree.
 */
import { bytesToHex, instanceKey, parseAmount } from "@largesse/core";
import type { Movement, PartyContract } from "@largesse/core/audit";
import { Asset, nativeToScVal, type rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import { inGroups } from "./guests.js";
import { HORIZON_URL, PASSPHRASE, sc, server } from "./stellar.js";

/** What one request to the RPC server may ask for. */
const TOPICS_PER_FILTER = 5;
const FILTERS_PER_REQUEST = 5;
const PER_PAGE = 1000;
const AT_ONCE = 4;

const symbol = (name: string) => xdr.ScVal.scvSymbol(name).toXDR("base64");

/** Every event that fits one of these topics, for as far back as the server remembers. */
async function eventsWith(topics: string[][], contract: string | null, from: number) {
  const filters = [];
  for (let i = 0; i < topics.length; i += TOPICS_PER_FILTER) {
    filters.push({
      type: "contract" as const,
      topics: topics.slice(i, i + TOPICS_PER_FILTER),
      ...(contract ? { contractIds: [contract] } : {}),
    });
  }
  const found: rpc.Api.EventResponse[] = [];
  let page = await server.getEvents({ startLedger: from, filters, limit: PER_PAGE });
  for (;;) {
    found.push(...page.events);
    // The server looks through a limited stretch at a time. A cursor starts with ledger * 2^32.
    const reached = Number(BigInt(page.cursor.split("-")[0] ?? 0) >> 32n);
    if (page.events.length < PER_PAGE && reached >= page.latestLedger) return found;
    page = await server.getEvents({ cursor: page.cursor, filters, limit: PER_PAGE });
  }
}

/** The first ledger whose events the server still has. A little later, because it moves on. */
export async function memoryStart(): Promise<number> {
  const { oldestLedger } = await server.getHealth();
  return oldestLedger + 50;
}

/** Every budget that was opened for this party, joined or not, as far back as events are kept. */
export async function budgetsOpenedFor(party: string, from: number): Promise<string[]> {
  const opened = await eventsWith([[symbol("open"), "**"]], null, from);
  return opened.flatMap(({ value, contractId }) => {
    const terms: unknown = scValToNative(value);
    const isOurs =
      typeof terms === "object" && terms !== null && Reflect.get(terms, "to") === party;
    return isOurs && contractId ? [contractId.toString()] : [];
  });
}

const transfer = (from: string | null, to: string | null) => [
  symbol("transfer"),
  from ? sc.address(from).toXDR("base64") : "*",
  to ? sc.address(to).toXDR("base64") : "*",
  "*",
];

async function transfersOf(token: string, contracts: string[], from: number): Promise<Movement[]> {
  const topics = contracts.flatMap((one) => [transfer(one, null), transfer(null, one)]);
  const size = TOPICS_PER_FILTER * FILTERS_PER_REQUEST;
  const groups = Array.from({ length: Math.ceil(topics.length / size) }, (_, i) =>
    topics.slice(i * size, (i + 1) * size),
  );
  const found = (await inGroups(groups, AT_ONCE, (group) => eventsWith(group, token, from))).flat();
  // A transfer between two of the contracts fits two topics, and may come from two requests.
  const once = new Map(found.map((event) => [event.id, event]));
  return [...once.values()].map(({ topic, value, txHash }) => {
    const [, payer, payee] = topic.map((part) => String(scValToNative(part)));
    const data: unknown = scValToNative(value);
    const amount = typeof data === "object" && data !== null ? Reflect.get(data, "amount") : data;
    if (!payer || !payee || typeof amount !== "bigint")
      throw new Error(`Odd transfer in ${txHash}`);
    return { from: payer, to: payee, amount, hash: txHash };
  });
}

interface Change {
  type: string;
  asset_code?: string;
  asset_issuer?: string;
  from?: string;
  to?: string;
  amount: string;
}
interface Operations {
  _embedded: { records: { transaction_successful: boolean; asset_balance_changes?: Change[] }[] };
}

/** The dollars one transaction moved, as Horizon has it. */
async function movedIn(hash: string, token: string): Promise<Movement[]> {
  const reply = await fetch(`${HORIZON_URL}/transactions/${hash}/operations?limit=100`);
  if (!reply.ok) throw new Error(`Horizon doesn't show ${hash}: ${reply.status}`);
  const { _embedded }: Operations = JSON.parse(await reply.text());
  return _embedded.records
    .filter((operation) => operation.transaction_successful)
    .flatMap((operation) => operation.asset_balance_changes ?? [])
    .flatMap(({ type, asset_code, asset_issuer, from, to, amount }) => {
      if (type !== "transfer" || !asset_code || !asset_issuer || !from || !to) return [];
      if (new Asset(asset_code, asset_issuer).contractId(PASSPHRASE) !== token) return [];
      return [{ from, to, amount: parseAmount(amount), hash }];
    });
}

const asText = (movements: Movement[]) =>
  movements
    .map(({ from, to, amount, hash }) => [hash, from, to, amount].join(" "))
    .sort((a, b) => a.localeCompare(b))
    .join("\n");

/**
 * Every transfer in and out of these contracts. `known` are transactions somebody named, for a party
 * the RPC server has already forgotten. Horizon keeps those for longer.
 */
export async function movementsOf(
  token: string,
  contracts: string[],
  known: string[],
  from: number,
): Promise<Movement[]> {
  const heard = await transfersOf(token, contracts, from);
  const hashes = [...new Set([...heard.map(({ hash }) => hash), ...known])];
  const mine = new Set(contracts);
  const seen = (await inGroups(hashes, AT_ONCE, (hash) => movedIn(hash, token)))
    .flat()
    .filter(({ from: payer, to: payee }) => mine.has(payer) || mine.has(payee));
  const heardIn = new Set(heard.map(({ hash }) => hash));
  if (asText(heard) !== asText(seen.filter(({ hash }) => heardIn.has(hash)))) {
    throw new Error("Stellar RPC and Horizon tell different stories about these transfers");
  }
  return seen;
}

/** What the party contract runs, and whom it pays. None of it can change after it was created. */
export async function readParty(party: string): Promise<PartyContract | null> {
  const { entries } = await server.getLedgerEntries(instanceKey(party));
  const data = entries[0]?.val;
  if (data?.type !== "contractData") return null;
  const { val } = data.contractData;
  if (val.type !== "scvContractInstance") return null;
  const { executable, storage } = val.instance;
  const isConfig = nativeToScVal(["Config"], { type: "symbol" }).toXDR("base64");
  const entry = storage?.find(({ key }) => key.toXDR("base64") === isConfig);
  const config: unknown = entry && scValToNative(entry.val);
  if (typeof config !== "object" || config === null) return null;
  const channelWasm: unknown = Reflect.get(config, "channel_wasm");
  return {
    wasm:
      executable.type === "contractExecutableWasm" ? bytesToHex(executable.wasmHash.toXDR()) : null,
    celebrant: String(Reflect.get(config, "celebrant")),
    token: String(Reflect.get(config, "token")),
    settler: String(Reflect.get(config, "settler")),
    channelWasm: channelWasm instanceof Uint8Array ? bytesToHex(channelWasm) : "",
  };
}
