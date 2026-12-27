import { execFileSync } from "node:child_process";
import {
  Address,
  Asset,
  Horizon,
  hash,
  Keypair,
  Networks,
  NotFoundError,
  nativeToScVal,
  Operation,
  rpc,
  scValToNative,
  type Transaction,
  TransactionBuilder,
  xdr,
} from "@stellar/stellar-sdk";

export const PASSPHRASE = Networks.TESTNET;
export const RPC_URL = "https://soroban-testnet.stellar.org";
export const HORIZON_URL = "https://horizon-testnet.stellar.org";
export const EXPLORER = "https://stellar.expert/explorer/testnet";

export const server = new rpc.Server(RPC_URL);
export const horizon = new Horizon.Server(HORIZON_URL);

/** Well above the network minimum, so a busy testnet ledger doesn't drop a measured run. */
const INCLUSION_FEE = "100000";
const TIMEOUT_SECONDS = 60;
const POLL_MS = 500;

/** Returns null when the account doesn't exist yet. Any other failure is still an error. */
export async function findAccount(address: string) {
  try {
    return await horizon.loadAccount(address);
  } catch (error) {
    if (error instanceof NotFoundError) return null;
    throw error;
  }
}

/** Where its installers put the Stellar CLI. A bare name could start any program on the PATH. */
const CLI =
  process.env.STELLAR_CLI ??
  (process.platform === "win32"
    ? "C:\\Program Files (x86)\\Stellar CLI\\stellar.exe"
    : "/usr/local/bin/stellar");

export const stellarCli = (...args: string[]): string =>
  execFileSync(CLI, args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });

/** Reads a key from the Stellar CLI's own store. The secret stays in memory. */
export const cliKey = (name: string): Keypair =>
  Keypair.fromSecret(stellarCli("keys", "secret", `largesse-${name}`).trim());

/** Derives a throwaway testnet key, so batch runs don't need a file of secrets. */
export function derivedKey(parent: Keypair, label: string): Keypair {
  return Keypair.fromRawEd25519Seed(hash(`${parent.secret()}:${label}`));
}

export function assetOf(issuer: string): Asset {
  return new Asset("USD", issuer);
}

export interface Resources {
  instructions: number;
  readBytes: number;
  writeBytes: number;
  readOnlyEntries: number;
  readWriteEntries: number;
  transactionBytes: number;
  resourceFee: string;
}

export interface Confirmed {
  hash: string;
  ledger: number;
  /** From sending the signed transaction to seeing it confirmed. */
  confirmMs: number;
  simulateMs: number;
  feeCharged: string;
  returnValue: unknown;
  events: ContractEvent[];
  /** Contract event bytes, which the network caps per transaction. */
  eventBytes: number;
  resources: Resources | null;
}

export interface ContractEvent {
  contract: string;
  topics: unknown[];
  data: unknown;
}

export class TransactionFailed extends Error {
  override readonly name = "TransactionFailed";
  constructor(
    readonly stage: "simulate" | "send" | "apply",
    message: string,
    readonly hash: string | null = null,
  ) {
    super(message);
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function build(source: string, operations: xdr.Operation[]): Promise<Transaction> {
  const account = await server.getAccount(source);
  const builder = new TransactionBuilder(account, {
    fee: INCLUSION_FEE,
    networkPassphrase: PASSPHRASE,
  });
  for (const operation of operations) builder.addOperation(operation);
  return builder.setTimeout(TIMEOUT_SECONDS).build();
}

export async function simulate(tx: Transaction) {
  const started = performance.now();
  const simulation = await server.simulateTransaction(tx);
  const simulateMs = Math.round(performance.now() - started);
  if (rpc.Api.isSimulationError(simulation)) {
    throw new TransactionFailed("simulate", simulation.error.split("\n")[0] ?? "simulation failed");
  }
  if (rpc.Api.isSimulationRestore(simulation)) {
    throw new TransactionFailed("simulate", "archived entries need restoring first");
  }
  return { simulation, simulateMs };
}

/** Simulates a call and returns its value without sending anything. */
export async function read(source: string, contract: string, fn: string, args: xdr.ScVal[] = []) {
  const { simulation } = await simulate(await build(source, [invoke(contract, fn, args)]));
  return simulation.result ? scValToNative(simulation.result.retval) : undefined;
}

export function invoke(contract: string, fn: string, args: xdr.ScVal[]): xdr.Operation {
  return Operation.invokeContractFunction({ contract, function: fn, args });
}

/** Simulates, signs, sends once and waits for the final result. Never sends twice. */
export async function submitContract(
  source: Keypair,
  operation: xdr.Operation,
): Promise<Confirmed> {
  const draft = await build(source.publicKey(), [operation]);
  const { simulation, simulateMs } = await simulate(draft);
  const tx = rpc.assembleTransaction(draft, simulation).build();
  tx.sign(source);
  const data = simulation.transactionData.build();
  const footprint = data.resources.footprint;
  return send(tx, simulateMs, {
    instructions: Number(data.resources.instructions),
    readBytes: Number(data.resources.diskReadBytes),
    writeBytes: Number(data.resources.writeBytes),
    readOnlyEntries: footprint.readOnly.length,
    readWriteEntries: footprint.readWrite.length,
    transactionBytes: tx.toEnvelope().toXDR().length,
    resourceFee: data.resourceFee.toString(),
  });
}

export async function submitClassic(
  source: Keypair,
  operations: xdr.Operation[],
  signers: Keypair[] = [],
): Promise<Confirmed> {
  const tx = await build(source.publicKey(), operations);
  tx.sign(source, ...signers);
  return send(tx, 0, null);
}

export async function send(
  tx: Transaction,
  simulateMs: number,
  resources: Resources | null,
): Promise<Confirmed> {
  const started = performance.now();
  const sent = await server.sendTransaction(tx);
  if (sent.status !== "PENDING") {
    const reason = sent.errorResult ? JSON.stringify(sent.errorResult.result) : sent.status;
    throw new TransactionFailed("send", reason, sent.hash);
  }
  const deadline = started + (TIMEOUT_SECONDS + 15) * 1000;
  while (performance.now() < deadline) {
    const found = await server.getTransaction(sent.hash);
    if (found.status === rpc.Api.GetTransactionStatus.SUCCESS) {
      const contractEvents = found.events.contractEventsXdr.flat();
      return {
        hash: sent.hash,
        ledger: found.ledger,
        confirmMs: Math.round(performance.now() - started),
        simulateMs,
        feeCharged: found.resultXdr.feeCharged.toString(),
        returnValue: found.returnValue ? scValToNative(found.returnValue) : undefined,
        events: contractEvents.map(readEvent),
        eventBytes: contractEvents.reduce((sum, event) => sum + event.toXDR().length, 0),
        resources,
      };
    }
    if (found.status === rpc.Api.GetTransactionStatus.FAILED) {
      throw new TransactionFailed("apply", JSON.stringify(found.resultXdr.result), sent.hash);
    }
    await sleep(POLL_MS);
  }
  throw new TransactionFailed("apply", "not confirmed in time", sent.hash);
}

function readEvent(event: xdr.ContractEvent): ContractEvent {
  const body = event.body.v0;
  return {
    contract: event.contractId ? Address.contract(event.contractId.toXDR()).toString() : "",
    topics: body.topics.map(scValToNative),
    data: scValToNative(body.data),
  };
}

export const sc = {
  address: (value: string) => Address.fromString(value).toScVal(),
  i128: (value: bigint) => nativeToScVal(value, { type: "i128" }),
  u32: (value: number) => xdr.ScVal.scvU32(value),
  bytes: (value: Uint8Array) => xdr.ScVal.scvBytes(value),
};
