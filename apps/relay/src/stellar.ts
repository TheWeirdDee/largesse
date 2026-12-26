import {
  type BudgetReading,
  bytesToHex,
  contractAddress,
  formatAmount,
  type Holder,
  hexToBytes,
  instanceKey,
  openBudget,
  readBudgets,
  readHolder,
  WAIT_LEDGERS,
} from "@largesse/core";
import {
  Account,
  Address,
  type Keypair,
  nativeToScVal,
  Operation,
  rpc,
  scValToNative,
  Transaction,
  TransactionBuilder,
  xdr,
} from "@stellar/stellar-sdk";
import {
  type Chain,
  ChainError,
  type Closed,
  type Deployed,
  type Item,
  type Outcome,
  type Prepared,
} from "./chain.js";
import type { Config } from "./config.js";

/** Well above the minimum, so a busy ledger doesn't leave a party waiting. */
const INCLUSION_FEE = "100000";
const VALID_SECONDS = 60;
const POLL_MS = 700;
const STARTING_XLM = "5";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** One account sends one transaction at a time, so its sequence numbers never collide. */
class Lane {
  #tail: Promise<unknown> = Promise.resolve();
  #sequence = 0n;

  constructor(readonly key: Keypair) {}

  run<T>(task: () => Promise<T>): Promise<T> {
    const result = this.#tail.then(task);
    this.#tail = result.catch(() => undefined);
    return result;
  }

  /** An RPC node can lag behind the one that confirmed our last transaction. */
  async account(server: rpc.Server): Promise<Account> {
    const found = await server.getAccount(this.key.publicKey());
    const known = BigInt(found.sequenceNumber());
    const sequence = known > this.#sequence ? known : this.#sequence;
    return new Account(this.key.publicKey(), String(sequence));
  }

  confirmed(tx: Transaction) {
    this.#sequence = BigInt(tx.sequence);
  }
}

export class StellarChain implements Chain {
  readonly #server: rpc.Server;
  readonly #token: string;
  readonly #deployer: Lane;
  readonly #settler: Lane;
  readonly #faucet: Lane;
  readonly #pool: Lane[];
  readonly #lanes: Map<string, Lane>;

  constructor(private readonly config: Config) {
    this.#server = new rpc.Server(config.rpcUrl, { timeout: 15_000 });
    this.#token = config.asset.contractId(config.passphrase);
    this.#deployer = new Lane(config.deployer);
    this.#settler = new Lane(config.settler);
    this.#faucet = new Lane(config.faucet);
    this.#pool = config.pool.map((key) => new Lane(key));
    this.#lanes = new Map(
      [this.#deployer, this.#settler, this.#faucet, ...this.#pool].map((lane) => [
        lane.key.publicKey(),
        lane,
      ]),
    );
  }

  holder(address: string): Promise<Holder> {
    return readHolder(this.#server, address, this.config.asset);
  }

  budgets(channels: string[]): Promise<BudgetReading> {
    return readBudgets(this.#server, this.#token, channels);
  }

  async createdBy(hash: string): Promise<string | null> {
    const found = await this.#server.getTransaction(hash);
    if (found.status !== rpc.Api.GetTransactionStatus.SUCCESS || !found.returnValue) return null;
    const value: unknown = scValToNative(found.returnValue);
    return typeof value === "string" ? value : null;
  }

  createParty(celebrant: string, salt: Uint8Array): Promise<Deployed> {
    const operation = Operation.createCustomContract({
      address: Address.fromString(this.config.deployer.publicKey()),
      wasmHash: hexToBytes(this.config.partyWasm),
      salt,
      constructorArgs: [
        Address.fromString(celebrant).toScVal(),
        Address.fromString(this.#token).toScVal(),
        Address.fromString(this.config.settler.publicKey()).toScVal(),
        xdr.ScVal.scvBytes(hexToBytes(this.config.channelWasm)),
      ],
    });
    return this.#deploy(this.#deployer, operation, salt);
  }

  openDemoBudget(
    party: string,
    commitmentKey: string,
    salt: Uint8Array,
    deposit: bigint,
  ): Promise<Deployed> {
    // The same request always lands on the same account, so repeating it can't fund twice.
    const lane = this.#pool[(salt[0] ?? 0) % this.#pool.length];
    if (!lane) throw new ChainError("There are no demo accounts");
    const terms = {
      token: this.#token,
      funder: lane.key.publicKey(),
      commitmentKey,
      to: party,
      deposit,
      waitLedgers: WAIT_LEDGERS,
    };
    return this.#deploy(lane, openBudget(terms, this.config.channelWasm, salt), salt);
  }

  async createAccount(address: string): Promise<void> {
    await this.#submit(this.#faucet, [
      Operation.createAccount({ destination: address, startingBalance: STARTING_XLM }),
    ]);
  }

  async giveDollars(address: string, amount: bigint): Promise<void> {
    await this.#submit(this.#faucet, [
      Operation.payment({
        destination: address,
        asset: this.config.asset,
        amount: formatAmount(amount),
      }),
    ]);
  }

  async prepareClose(party: string, items: Item[]): Promise<Prepared> {
    const entry = (key: string, val: xdr.ScVal) =>
      new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(key), val });
    const argument = xdr.ScVal.scvVec(
      items.map(({ channel, amount, signature }) =>
        xdr.ScVal.scvMap([
          entry("amount", nativeToScVal(amount, { type: "i128" })),
          entry("channel", Address.fromString(channel).toScVal()),
          entry("signature", xdr.ScVal.scvBytes(hexToBytes(signature))),
        ]),
      ),
    );
    const tx = await this.#contractTransaction(
      this.#settler,
      Operation.invokeContractFunction({
        contract: party,
        function: "close_all",
        args: [argument],
      }),
    );
    return { hash: bytesToHex(tx.hash()), envelope: tx.toXDR() };
  }

  async send(envelope: string): Promise<void> {
    const sent = await this.#server.sendTransaction(this.#parse(envelope));
    if (sent.status === "PENDING" || sent.status === "DUPLICATE") return;
    const reason = sent.errorResult?.result.type ?? sent.status;
    throw new ChainError(`Not accepted: ${reason}`, sent.status === "ERROR");
  }

  async outcome({ hash, envelope }: Prepared): Promise<Outcome> {
    const tx = this.#parse(envelope);
    const found = await this.#server.getTransaction(hash);
    if (found.status === rpc.Api.GetTransactionStatus.NOT_FOUND) {
      const expires = Number(tx.timeBounds?.maxTime ?? 0);
      return { state: found.latestLedgerCloseTime > expires ? "dropped" : "pending" };
    }
    this.#lanes.get(tx.source)?.confirmed(tx);
    if (found.status === rpc.Api.GetTransactionStatus.FAILED) {
      return { state: "failed", reason: found.resultXdr.result.type };
    }
    const outcome = {
      state: "confirmed" as const,
      ledger: found.ledger,
      closed: [] as Closed[],
      skipped: [] as { channel: string; reason: number }[],
      paid: 0n,
      held: false,
    };
    for (const event of found.events.contractEventsXdr.flat()) {
      const [name, subject] = event.body.v0.topics.map((topic): unknown => scValToNative(topic));
      const data = scValToNative(event.body.v0.data);
      if (name === "channel_closed") {
        const channel = String(subject);
        const { paid, refunded, held } = data;
        outcome.closed.push({ channel, paid, refunded, held });
      } else if (name === "channel_skipped") {
        outcome.skipped.push({ channel: String(subject), reason: Number(data.reason) });
      } else if (name === "party_paid") {
        outcome.paid += BigInt(data.amount);
      } else if (name === "payout_held") {
        outcome.held = true;
      }
    }
    return outcome;
  }

  #parse(envelope: string): Transaction {
    const tx = TransactionBuilder.fromXDR(envelope, this.config.passphrase);
    if (!(tx instanceof Transaction)) throw new ChainError("Not a plain transaction");
    return tx;
  }

  #deploy(lane: Lane, operation: xdr.Operation, salt: Uint8Array): Promise<Deployed> {
    const contract = contractAddress(this.config.passphrase, lane.key.publicKey(), salt);
    return lane.run(async () => {
      const { entries } = await this.#server.getLedgerEntries(instanceKey(contract));
      if (entries.length > 0) return { contract, hash: null };
      const tx = await this.#contractTransaction(lane, operation);
      return { contract, hash: await this.#confirm(tx) };
    });
  }

  async #build(lane: Lane, operations: xdr.Operation[]): Promise<Transaction> {
    const builder = new TransactionBuilder(await lane.account(this.#server), {
      fee: INCLUSION_FEE,
      networkPassphrase: this.config.passphrase,
    });
    for (const operation of operations) builder.addOperation(operation);
    return builder.setTimeout(VALID_SECONDS).build();
  }

  async #contractTransaction(lane: Lane, operation: xdr.Operation): Promise<Transaction> {
    const draft = await this.#build(lane, [operation]);
    const simulation = await this.#server.simulateTransaction(draft);
    if (rpc.Api.isSimulationError(simulation)) {
      throw new ChainError(simulation.error.split("\n")[0] ?? "Simulation failed", true);
    }
    if (rpc.Api.isSimulationRestore(simulation)) {
      throw new ChainError("The network has archived something this needs", true);
    }
    const tx = rpc.assembleTransaction(draft, simulation).build();
    tx.sign(lane.key);
    return tx;
  }

  #submit(lane: Lane, operations: xdr.Operation[]): Promise<string> {
    return lane.run(async () => {
      const tx = await this.#build(lane, operations);
      tx.sign(lane.key);
      return this.#confirm(tx);
    });
  }

  async #confirm(tx: Transaction): Promise<string> {
    const prepared = { hash: bytesToHex(tx.hash()), envelope: tx.toXDR() };
    await this.send(prepared.envelope);
    for (;;) {
      await sleep(POLL_MS);
      const { state } = await this.outcome(prepared);
      if (state === "pending") continue;
      if (state === "dropped") throw new ChainError("Not confirmed in time", true);
      if (state === "failed") throw new ChainError("The transaction failed", true);
      return prepared.hash;
    }
  }
}
