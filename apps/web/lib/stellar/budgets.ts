/** Everything that needs the Stellar SDK. Always import this lazily: it's big. */
import {
  type Budget,
  bytesToHex,
  contractAddress,
  openBudget,
  readBudgets,
  readHolder,
  signCommitment,
  WAIT_LEDGERS,
} from "@largesse/core";
import {
  Account,
  Asset,
  Keypair,
  Operation,
  rpc,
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
export const prepareAsk = (channel: string, funder: string) =>
  prepareContract(funder, call(channel, "close_start"));

/** Moves what's left back to the funder, once the wait is over. */
export const prepareTake = (channel: string, funder: string) =>
  prepareContract(funder, call(channel, "refund"));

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
  const paid = new Set<string>();
  let url = `${NETWORK.horizonUrl}/accounts/${wallet}/operations?order=desc&limit=${PAGE}`;
  try {
    for (let page = 0; page < PAGES; page++) {
      const reply = await fetch(url);
      if (reply.status === 404) return [];
      if (!reply.ok) throw new Error(`Horizon answered ${reply.status}`);
      const { _links, _embedded }: Operations = await reply.json();
      for (const { asset_balance_changes: changes = [] } of _embedded.records) {
        for (const { from, to } of changes)
          if (from === wallet && to?.startsWith("C")) paid.add(to);
      }
      if (_embedded.records.length < PAGE) break;
      url = _links.next.href;
    }
    const { budgets } = await readBudgets(server, NETWORK.token, [...paid]);
    return [...budgets.values()].filter(
      ({ wasm, funder, balance }) =>
        wasm === NETWORK.channelWasm && funder === wallet && balance > 0n,
    );
  } catch (error) {
    throw new StellarError("network", String(error));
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

/** Whether an account can take the test dollar right now. A refund to one that can't bounces. */
export async function canReceive(address: string): Promise<boolean> {
  try {
    return (await readHolder(server, address, dollar)).dollars !== null;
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

async function build(source: string, operation: xdr.Operation): Promise<Transaction> {
  return new TransactionBuilder(await accountOf(source), {
    fee: INCLUSION_FEE,
    networkPassphrase: NETWORK.passphrase,
  })
    .addOperation(operation)
    .setTimeout(VALID_SECONDS)
    .build();
}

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

async function prepareContract(source: string, operation: xdr.Operation): Promise<Unsigned> {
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
