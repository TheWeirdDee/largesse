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
  Asset,
  Keypair,
  Operation,
  rpc,
  Transaction,
  TransactionBuilder,
  type xdr,
} from "@stellar/stellar-sdk";
import { NETWORK } from "../network";
import { StellarError } from "./errors";

const INCLUSION_FEE = "100000";
/** Long enough to find the wallet, read what it says and approve. */
const VALID_SECONDS = 300;
const POLL_MS = 900;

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
  const tx = await build(address, Operation.changeTrust({ asset: dollar }));
  return unsignedFrom(tx);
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

/** Sends a signed transaction once and waits until Stellar has a final answer. */
export async function submit(signedXdr: string): Promise<string> {
  const tx = TransactionBuilder.fromXDR(signedXdr, NETWORK.passphrase);
  if (!(tx instanceof Transaction)) throw new StellarError("failed", "Not a plain transaction");
  const hash = bytesToHex(tx.hash());
  let sent: rpc.Api.SendTransactionResponse;
  try {
    sent = await server.sendTransaction(tx);
  } catch {
    // The request may have arrived before the connection broke, so look before giving up.
    return waitFor(hash);
  }
  if (sent.status === "ERROR" || sent.status === "TRY_AGAIN_LATER") {
    throw new StellarError("failed", sent.errorResult?.result.type ?? sent.status);
  }
  return waitFor(hash);
}

export async function waitFor(hash: string, seconds = 45): Promise<string> {
  const deadline = Date.now() + seconds * 1000;
  while (Date.now() < deadline) {
    await sleep(POLL_MS);
    const found = await server.getTransaction(hash).catch(() => null);
    if (found?.status === rpc.Api.GetTransactionStatus.SUCCESS) return hash;
    if (found?.status === rpc.Api.GetTransactionStatus.FAILED) {
      throw new StellarError("failed", found.resultXdr.result.type);
    }
  }
  throw new StellarError("unconfirmed");
}

async function build(source: string, operation: xdr.Operation): Promise<Transaction> {
  try {
    return new TransactionBuilder(await server.getAccount(source), {
      fee: INCLUSION_FEE,
      networkPassphrase: NETWORK.passphrase,
    })
      .addOperation(operation)
      .setTimeout(VALID_SECONDS)
      .build();
  } catch (error) {
    const text = String(error);
    throw new StellarError(/account not found/i.test(text) ? "failed" : "network", text);
  }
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
