/** Everything that needs the Stellar SDK. Always import this lazily: it's big. */
import {
  type Budget,
  bytesToHex,
  type Control,
  contractAddress,
  openBudget,
  readBudgets,
  readControl,
  readHolder,
  readPasskeyHolder,
  signCommitment,
  WAIT_LEDGERS,
} from "@largesse/core";
import {
  Account,
  Address,
  Asset,
  Keypair,
  nativeToScVal,
  Operation,
  rpc,
  StrKey,
  scValToNative,
  Transaction,
  TransactionBuilder,
  xdr,
} from "@stellar/stellar-sdk";
import { NETWORK } from "../network";
import { StellarError } from "./errors";

const INCLUSION_FEE = "100000";
/** Long enough to find the wallet, read what it says and approve. */
const VALID_SECONDS = 300;
const POLL_MS = 900;
const LOOKS_FOR_ACCOUNT = 8;
/** Questions between two copies of a transaction that may never have arrived. */
const RESEND_EVERY = 5;

const server = new rpc.Server(NETWORK.rpcUrl, { timeout: 15_000 });
const dollar = new Asset(NETWORK.assetCode, NETWORK.assetIssuer);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A transaction ready for a wallet to sign. */
export interface Unsigned {
  xdr: string;
  hash: string;
}

export function newSprayKey() {
  const key = Keypair.random();
  return { secret: key.secret(), publicKey: bytesToHex(key.rawPublicKey()) };
}

/** Signs running totals for one budget. */
export function totalSigner(secret: string, channel: string): (total: bigint) => string {
  const key = Keypair.fromSecret(secret);
  return (total) => bytesToHex(signCommitment(key, NETWORK.passphrase, channel, total));
}

export async function prepareBudget(terms: {
  funder: string;
  commitmentKey: string;
  party: string;
  deposit: bigint;
}): Promise<Unsigned & { channel: string }> {
  const salt = crypto.getRandomValues(new Uint8Array(32));
  const operation = openBudget(
    { ...terms, to: terms.party, token: NETWORK.token, waitLedgers: WAIT_LEDGERS },
    NETWORK.channelWasm,
    salt,
  );
  const unsigned = await prepareContract(terms.funder, operation);
  return { ...unsigned, channel: contractAddress(NETWORK.passphrase, terms.funder, salt) };
}

/** Lets a wallet hold the test dollar. */
export async function prepareTrustline(address: string): Promise<Unsigned> {
  for (let attempt = 1; ; attempt++) {
    try {
      return unsignedFrom(await build(address, Operation.changeTrust({ asset: dollar })));
    } catch (error) {
      // An account that was opened a moment ago isn't known to every Stellar server yet.
      const isNew = error instanceof StellarError && error.problem === "failed";
      if (!isNew || attempt === LOOKS_FOR_ACCOUNT) throw error;
      await sleep(1000);
    }
  }
}

const call = (channel: string, name: string) =>
  Operation.invokeContractFunction({ contract: channel, function: name, args: [] });

/** Starts the wait. Only the account that funded the budget can do this. */
export const askBack = (channel: string) => call(channel, "close_start");
/** Moves what's left back to the funder, once the wait is over. */
export const takeBack = (channel: string) => call(channel, "refund");

/** Moves dollars from one account to another. Passkey accounts have no other way to do that. */
export const moveDollars = (from: string, to: string, amount: bigint) =>
  Operation.invokeContractFunction({
    contract: NETWORK.token,
    function: "transfer",
    args: [
      Address.fromString(from).toScVal(),
      Address.fromString(to).toScVal(),
      nativeToScVal(amount, { type: "i128" }),
    ],
  });

/** The health check is the smallest answer that has it. The ledger itself can be a megabyte. */
export async function latestLedger(): Promise<number> {
  try {
    return (await server.getHealth()).latestLedger;
  } catch (error) {
    throw new StellarError("network", String(error));
  }
}

export async function readBudget(
  channel: string,
): Promise<{ budget: Budget | null; latestLedger: number }> {
  try {
    const { budgets, latestLedger } = await readBudgets(server, NETWORK.token, [channel]);
    const budget = budgets.get(channel) ?? null;
    return { budget: budget?.wasm === NETWORK.channelWasm ? budget : null, latestLedger };
  } catch (error) {
    throw new StellarError("network", String(error));
  }
}

interface Operations {
  _links: { next: { href: string } };
  _embedded: { records: { asset_balance_changes?: { from?: string; to?: string }[] }[] };
}

const PAGE = 200;
const PAGES = 5;

/**
 * The budgets a wallet opened that still hold money. For a guest who lost the address: Horizon keeps
 * what every account did, and the ledger says which of the contracts it paid are budgets of ours.
 */
export async function budgetsOf(wallet: string): Promise<Budget[]> {
  try {
    const paid = await (StrKey.isValidContract(wallet) ? paidByPasskey : paidByAccount)(wallet);
    const { budgets } = await readBudgets(server, NETWORK.token, [...paid]);
    return [...budgets.values()].filter(
      ({ wasm, funder, balance }) =>
        wasm === NETWORK.channelWasm && funder === wallet && balance > 0n,
    );
  } catch (error) {
    throw new StellarError("network", String(error));
  }
}

async function paidByAccount(wallet: string): Promise<Set<string>> {
  const paid = new Set<string>();
  let url = `${NETWORK.horizonUrl}/accounts/${wallet}/operations?order=desc&limit=${PAGE}`;
  for (let page = 0; page < PAGES; page++) {
    const reply = await fetch(url);
    if (reply.status === 404) return paid;
    if (!reply.ok) throw new Error(`Horizon answered ${reply.status}`);
    const { _links, _embedded }: Operations = await reply.json();
    for (const { asset_balance_changes: changes = [] } of _embedded.records) {
      for (const { from, to } of changes) if (from === wallet && to?.startsWith("C")) paid.add(to);
    }
    if (_embedded.records.length < PAGE) break;
    url = _links.next.href;
  }
  return paid;
}

/** One question to the server covers this many ledgers at most. */
const EVENTS_REACH = 10_000;
const EVENTS_AT_ONCE = 4;
const EVENTS_TRIES = 4;
/** The oldest ledgers are forgotten while we ask, so the first question stays clear of them. */
const EVENTS_MARGIN = 100;

/**
 * Horizon keeps no history for a passkey's account, because that's a contract. Stellar's servers
 * remember the dollar's transfers for about a week, which outlasts the wait of any budget.
 */
async function paidByPasskey(wallet: string): Promise<Set<string>> {
  const sent = [xdr.ScVal.scvSymbol("transfer"), Address.fromString(wallet).toScVal()];
  const topics = [[...sent.map((topic) => topic.toXDR("base64")), "**"]];
  const paid = new Set<string>();
  const filter: rpc.Api.EventFilter = { type: "contract", contractIds: [NETWORK.token], topics };
  for await (const events of eventsOf(filter)) {
    for (const { topic } of events) {
      const to: unknown = topic[2] && scValToNative(topic[2]);
      if (typeof to === "string" && to.startsWith("C")) paid.add(to);
    }
  }
  return paid;
}

/** Everything Stellar's servers still remember, the newest first. */
async function* eventsOf(filter: rpc.Api.EventFilter): AsyncGenerator<rpc.Api.EventResponse[]> {
  const { oldestLedger, latestLedger: newest } = await again(() => server.getHealth());
  const from = oldestLedger + EVENTS_MARGIN;
  const starts = Array.from({ length: Math.ceil((newest + 1 - from) / EVENTS_REACH) }, (_, i) =>
    Math.max(from, newest + 1 - (i + 1) * EVENTS_REACH),
  );
  let endLedger = newest + 1;
  const ask = async (startLedger: number, until: number) => {
    const range = { startLedger, endLedger: until, filters: [filter], limit: PAGE };
    return (await again(() => server.getEvents(range))).events;
  };
  while (starts.length > 0) {
    const questions = starts.splice(0, EVENTS_AT_ONCE).map((start) => {
      const until = endLedger;
      endLedger = start;
      return ask(start, until);
    });
    yield (await Promise.all(questions)).flat();
  }
}

/**
 * The transactions a new contract took part in, for as long as Stellar remembers them. The one that
 * opened it is among them. Only those that went through are given.
 */
export async function* transactionsOf(contract: string): AsyncGenerator<xdr.TransactionEnvelope> {
  try {
    for await (const events of eventsOf({ type: "contract", contractIds: [contract] })) {
      for (const hash of new Set(events.map(({ txHash }) => txHash))) {
        const found = await again(() => server.getTransaction(hash));
        if (found.status === rpc.Api.GetTransactionStatus.SUCCESS) yield found.envelopeXdr;
      }
    }
  } catch (error) {
    throw new StellarError("network", String(error));
  }
}

/** The public server stumbles over a question now and then, and answers it the next time. */
async function again<T>(question: () => Promise<T>): Promise<T> {
  for (let left = EVENTS_TRIES - 1; ; left--) {
    try {
      return await question();
    } catch (error) {
      if (left === 0) throw error;
      await sleep(POLL_MS);
    }
  }
}

/**
 * Whether an opening that was signed at `signedAt` can no longer happen. The network's own clock and
 * history decide. A server that is behind, or doesn't remember that far back, proves nothing.
 */
export async function neverOpened(hash: string, signedAt: number): Promise<boolean> {
  const found = await server.getTransaction(hash).catch((error: unknown) => {
    throw new StellarError("network", String(error));
  });
  if (found.status !== rpc.Api.GetTransactionStatus.NOT_FOUND) {
    return found.status === rpc.Api.GetTransactionStatus.FAILED;
  }
  const signed = signedAt / 1000;
  const isOver = found.latestLedgerCloseTime > signed + 2 * VALID_SECONDS;
  return isOver && found.oldestLedgerCloseTime < signed - VALID_SECONDS;
}

/** Who can act for a passkey's account. Null when the ledger doesn't show it. */
export async function controlOf(account: string): Promise<Control | null> {
  try {
    return await readControl(server, account);
  } catch (error) {
    throw new StellarError("network", String(error));
  }
}

/** The dollars an account holds. Null when it can't take any, and then a refund to it bounces. */
export async function dollarsOf(address: string): Promise<bigint | null> {
  try {
    const holder = StrKey.isValidContract(address)
      ? await readPasskeyHolder(server, address, NETWORK.token)
      : await readHolder(server, address, dollar);
    return holder.dollars;
  } catch (error) {
    throw new StellarError("network", String(error));
  }
}

/** Sends a signed transaction and waits until Stellar has a final answer. */
export async function submit(signedXdr: string): Promise<string> {
  const tx = TransactionBuilder.fromXDR(signedXdr, NETWORK.passphrase);
  if (!(tx instanceof Transaction)) throw new StellarError("failed", "Not a plain transaction");
  // A phone cuts the connection when it switches back from the wallet, so there may be no answer.
  const sent = await server.sendTransaction(tx).catch(() => null);
  if (sent?.status === "ERROR") {
    throw new StellarError("failed", sent.errorResult?.result.type ?? sent.status);
  }
  const arrived = sent !== null && sent.status !== "TRY_AGAIN_LATER";
  return waitFor(tx, arrived);
}

/**
 * Asks what became of a transaction. One that may not have arrived is sent again while Stellar
 * doesn't know it. The same signed copy can only ever apply once, and a refusal of a second copy
 * says nothing about the first, so only the answer about the transaction itself counts.
 */
async function waitFor(tx: Transaction, arrived: boolean, seconds = 45): Promise<string> {
  const hash = bytesToHex(tx.hash());
  const deadline = Date.now() + seconds * 1000;
  let known = arrived;
  for (let asked = 1; Date.now() < deadline; asked++) {
    await sleep(POLL_MS);
    const found = await server.getTransaction(hash).catch(() => null);
    if (found?.status === rpc.Api.GetTransactionStatus.SUCCESS) return hash;
    if (found?.status === rpc.Api.GetTransactionStatus.FAILED) {
      throw new StellarError("failed", found.resultXdr.result.type);
    }
    if (found && !known && asked % RESEND_EVERY === 0) {
      const again = await server.sendTransaction(tx).catch(() => null);
      known = again?.status === "PENDING" || again?.status === "DUPLICATE";
    }
  }
  throw new StellarError("unconfirmed");
}

const transaction = (source: Account, operation: xdr.Operation): Transaction =>
  new TransactionBuilder(source, { fee: INCLUSION_FEE, networkPassphrase: NETWORK.passphrase })
    .addOperation(operation)
    .setTimeout(VALID_SECONDS)
    .build();

const build = async (source: string, operation: xdr.Operation): Promise<Transaction> =>
  transaction(await accountOf(source), operation);

/** The SDK's own `getAccount` calls a lost connection "Account not found", so this asks itself. */
async function accountOf(address: string): Promise<Account> {
  const accountId = Keypair.fromPublicKey(address).xdrAccountId();
  const { entries } = await server
    .getLedgerEntries(xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId })))
    .catch((error: unknown) => {
      throw new StellarError("network", String(error));
    });
  const found = entries[0]?.val;
  if (found?.type !== "account") throw new StellarError("failed", "Account not found");
  return new Account(address, String(found.account.seqNum));
}

export async function prepareContract(source: string, operation: xdr.Operation): Promise<Unsigned> {
  const draft = await build(source, operation);
  const simulation = await server.simulateTransaction(draft).catch((error: unknown) => {
    throw new StellarError("network", String(error));
  });
  if (rpc.Api.isSimulationError(simulation)) throw new StellarError("failed", simulation.error);
  return unsignedFrom(rpc.assembleTransaction(draft, simulation).build());
}

const unsignedFrom = (tx: Transaction): Unsigned => ({
  xdr: tx.toXDR(),
  hash: bytesToHex(tx.hash()),
});
