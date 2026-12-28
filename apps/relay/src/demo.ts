import { dollars, type Holder, hexToBytes, type Passkey } from "@largesse/core";
import {
  type AccountReply,
  type Allowance,
  type AllowancesReply,
  type BudgetReply,
  FEES,
} from "@largesse/core/wire";
import { StrKey } from "@stellar/stellar-sdk";
import type { Chain, Deployed } from "./chain.js";
import { messageOf, Refused } from "./errors.js";
import { Shared } from "./limits.js";
import { log } from "./log.js";
import { type Parties, sha256 } from "./parties.js";
import type { Recent, Store } from "./store.js";

export const DAY = 24 * 60 * 60 * 1000;
/** Said when a day's total is used up. It frees up a little at a time. */
const AN_HOUR = 3600;
export const DEMO_BUDGET = dollars(200n);
const WALLET_DOLLARS = dollars(250n);

/** Enough for a table of people who open the demo at the same moment. */
const SPARES = 12;
/** The network archives an unused contract after about a week. */
const SPARE_LIFE = 5 * DAY;
export const DEMOS_PER_DAY = 500;
export const BUDGETS_PER_DEMO = 12;
/** Every demo budget ties up our test dollars until its party settles. */
export const BUDGETS_PER_DAY = 2000;
/** Opening an account and paying into it are one each. */
export const GRANTS_PER_NEW_WALLET = 2;
/** Room for a full party of new wallets. Opening an account costs our faucet 5 test lumens. */
export const GRANTS_PER_DAY = 600;
/** What a faucet filled by `relay-accounts.ts` can pay for in one day. */
export const MOST_GRANTS_PER_DAY = 2000;
/**
 * Wallets and passkeys share the day's total, but neither can use the last fifth of it. Whatever
 * happens to one of them, people can still come in the other way.
 */
const KEPT_FOR_THE_OTHER = 1 / 5;
/** Said in the log while there is still time to do something about it. */
const RUNNING_LOW = 1 / 4;
/** Twice what it takes, for when Stellar fails us. */
const GRANTS_PER_WALLET = 2 * GRANTS_PER_NEW_WALLET;
/** An RPC node can be a ledger or two behind the one that confirmed what we sent. */
const READ_ATTEMPTS = 8;

const DETAILS = {
  name: "Bisi turns 60",
  celebrantName: "Bisi",
  hostName: "Kemi",
  date: null,
};

/**
 * Parties anyone can try without a wallet. They go through the same contracts, checks and
 * settlement as every other party. The only difference is that our accounts put up the dollars.
 */
export class Demo {
  readonly #opening = new Shared<string>();
  readonly #settingUp = new Shared<AccountReply>();
  #stocking = false;
  /** Parties being opened right now, which the day's count can't see yet. */
  #starting = 0;

  constructor(
    private readonly store: Store,
    private readonly chain: Chain,
    private readonly parties: Parties,
    private readonly celebrant: string,
    private readonly grantsPerDay = GRANTS_PER_DAY,
    private readonly pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms)),
  ) {}

  /** Keeps a few party contracts deployed ahead of time, so a visitor doesn't wait for one. */
  async stock() {
    if (this.#stocking) return;
    this.#stocking = true;
    try {
      while (this.store.countSpares(Date.now() - SPARE_LIFE) < SPARES) {
        const { contract, hash } = await this.#deploy();
        this.store.addSpare(contract, hash);
      }
    } catch (error) {
      log("couldn't stock demo parties", { error: messageOf(error) });
    } finally {
      this.#stocking = false;
    }
  }

  start(token: string): Promise<string> {
    return this.#opening.run(sha256(token), () => this.#start(token));
  }

  async #start(token: string): Promise<string> {
    const known = this.store.partyByToken(sha256(token));
    if (known) return known.code;
    const today = this.store.recentParties(true, Date.now() - DAY).count + this.#starting;
    if (today >= DEMOS_PER_DAY || this.store.isNearlyFull()) throw new Refused("busy", AN_HOUR);
    this.#starting++;
    try {
      const deployed = this.#spare() ?? (await this.#deployNow());
      void this.stock();
      const details = { ...DETAILS, celebrant: this.celebrant };
      return this.parties.add(details, sha256(token), deployed, true);
    } finally {
      this.#starting--;
    }
  }

  /** Opens a budget for a key made in the visitor's browser. Repeating it finds the same one. */
  async fund(code: string, commitmentKey: string): Promise<BudgetReply> {
    const party = this.store.party(code);
    if (!party) throw new Refused("missing");
    if (!party.demo) throw new Refused("budget");
    if (party.status !== "open" && party.status !== "paused") throw new Refused("closed");
    // A place is taken before any money moves and isn't given back, so budgets that are opened and
    // never brought to the party count as well.
    if (!this.store.hasDemoBudget(code, commitmentKey)) {
      if (this.store.countDemoBudgets(0, code) >= BUDGETS_PER_DEMO) throw new Refused("full");
      if (this.store.countDemoBudgets(Date.now() - DAY) >= BUDGETS_PER_DAY) {
        throw new Refused("busy", AN_HOUR);
      }
      this.store.addDemoBudget(code, commitmentKey);
    }
    const salt = hexToBytes(sha256(`budget:${party.contract}:${commitmentKey}`));
    try {
      const { contract, hash } = await this.chain.openDemoBudget(
        party.contract,
        commitmentKey,
        salt,
        DEMO_BUDGET,
      );
      return { channel: contract, deposit: String(DEMO_BUDGET), hash };
    } catch (error) {
      log("couldn't open a demo budget", { code, error: messageOf(error) });
      throw new Refused("network");
    }
  }

  /**
   * Gets a visitor's own wallet ready. Creating the account and paying in are ours to do, and
   * adding the dollar in between takes the owner's signature.
   */
  setUpWallet(address: string): Promise<AccountReply> {
    return this.#settingUp.run(`dollars:${address}`, () =>
      this.#help(address, async (holder) => {
        // An account is opened by its key. A passkey's can't be opened from its address alone.
        if (!holder.exists && StrKey.isValidContract(address)) throw new Refused("missing");
        if (!holder.exists) return this.#open(address, holder);
        if (holder.dollars === null || holder.dollars >= WALLET_DOLLARS) return null;
        const { dollars: had } = holder;
        this.#grant(address);
        await this.chain.giveDollars(address, WALLET_DOLLARS);
        return ({ dollars: has }) => has !== null && has > had;
      }),
    );
  }

  /** Opens an account that isn't there yet, or gives it lumens for its fees. Never any dollars. */
  openAccount(address: string): Promise<AccountReply> {
    return this.#settingUp.run(`open:${address}`, () =>
      this.#help(address, (holder) => this.#open(address, holder)),
    );
  }

  /**
   * Opens the account a passkey will own, with test dollars in it when its owner means to spray.
   * Both are counted like any other wallet's, though no lumens go in: only the fee is ours.
   */
  openPasskey(
    sponsor: string,
    salt: string,
    passkey: Passkey,
    withDollars: boolean,
  ): Promise<AccountReply> {
    if (!this.chain.sponsors.includes(sponsor)) throw new Refused("input");
    const bytes = hexToBytes(salt);
    const address = this.chain.passkeyAddress(sponsor, bytes);
    return this.#settingUp.run(`passkey:${address}`, () =>
      this.#help(address, async ({ exists, dollars: had }) => {
        const work: Promise<unknown>[] = [];
        const isShort = withDollars && (had ?? 0n) < WALLET_DOLLARS;
        if (!exists) this.#grant(address);
        if (isShort) this.#grant(address);
        if (!exists) work.push(this.chain.openPasskeyAccount(sponsor, bytes, passkey));
        // Dollars can wait at an address nobody has opened yet, so neither has to go first.
        if (isShort) work.push(this.chain.giveDollars(address, WALLET_DOLLARS));
        if (work.length === 0) return null;
        // Both are left to finish, so that trying again never overtakes one of them.
        for (const result of await Promise.allSettled(work)) {
          if (result.status === "rejected") throw result.reason;
        }
        return ({ dollars: has }) => has !== null && (!isShort || has > (had ?? 0n));
      }),
    );
  }

  async #open(address: string, { state, exists, lumens }: Holder): Promise<Seen | null> {
    if (state === "issuer" || (exists && state !== "poor" && lumens >= FEES)) return null;
    this.#grant(address);
    if (exists) await this.chain.giveLumens(address);
    else await this.chain.createAccount(address);
    return (holder) => holder.exists && holder.lumens > lumens;
  }

  /** Counted before anything is sent, so an account that keeps failing doesn't cost for ever. */
  #grant(address: string) {
    const kind = StrKey.isValidContract(address) ? "passkeys" : "wallets";
    const { left, limit, nextAt } = this.grants(kind);
    if (left === 0) {
      const wait = Math.ceil(((nextAt ?? 0) - Date.now()) / 1000);
      throw new Refused("busy", Math.max(60, Math.min(wait, AN_HOUR)));
    }
    if (this.store.countGrants(0, address) >= GRANTS_PER_WALLET) throw new Refused("busy", AN_HOUR);
    this.store.addGrant(address);
    if (left - 1 === Math.floor(limit * RUNNING_LOW)) {
      log("test dollars for new accounts run low", { kind, left: left - 1, limit });
    }
  }

  /** What one kind of account can still get today. */
  grants(kind: "wallets" | "passkeys"): Allowance {
    const since = Date.now() - DAY;
    const wallets = this.store.recentGrants(since, "G");
    const passkeys = this.store.recentGrants(since, "C");
    const mine = kind === "wallets" ? wallets : passkeys;
    const limit = Math.ceil(this.grantsPerDay * (1 - KEPT_FOR_THE_OTHER));
    const everybody = this.grantsPerDay - wallets.count - passkeys.count;
    const left = Math.max(0, Math.min(limit - mine.count, everybody));
    const first = limit <= mine.count ? mine.first : earliest(wallets.first, passkeys.first);
    return { limit, left, nextAt: first === null ? null : first + DAY };
  }

  /** The rest of what is ours to give away in a day. */
  allowances(): Pick<AllowancesReply, "wallets" | "passkeys" | "demos" | "demoBudgets"> {
    const since = Date.now() - DAY;
    return {
      wallets: this.grants("wallets"),
      passkeys: this.grants("passkeys"),
      demos: allowanceOf(DEMOS_PER_DAY, this.store.recentParties(true, since)),
      demoBudgets: allowanceOf(BUDGETS_PER_DAY, this.store.recentDemoBudgets(since)),
    };
  }

  /** Does what an account needs, and answers with what the ledger shows afterwards. */
  async #help(
    address: string,
    work: (holder: Holder) => Promise<Seen | null>,
  ): Promise<AccountReply> {
    try {
      const before = await this.chain.holder(address);
      const seen = await work(before);
      if (!seen) return accountReply(before);
      for (let attempt = 0; attempt < READ_ATTEMPTS; attempt++) {
        if (attempt > 0) await this.pause(1000);
        const holder = await this.chain.holder(address);
        if (seen(holder)) return accountReply(holder);
      }
      throw new Error("The ledger doesn't show it yet");
    } catch (error) {
      if (error instanceof Refused) throw error;
      log("couldn't set up a wallet", { error: messageOf(error) });
      throw new Refused("network");
    }
  }

  #spare(): Deployed | null {
    const spare = this.store.takeSpare();
    return spare && { contract: spare.contract, hash: spare.hash };
  }

  async #deployNow(): Promise<Deployed> {
    try {
      return await this.#deploy();
    } catch (error) {
      log("couldn't deploy a demo party", { error: messageOf(error) });
      throw new Refused("network");
    }
  }

  #deploy(): Promise<Deployed> {
    return this.chain.createParty(this.celebrant, crypto.getRandomValues(new Uint8Array(32)));
  }
}

/** Whether a reading shows what was just sent. */
type Seen = (holder: Holder) => boolean;

export const accountReply = ({ state, exists, dollars, lumens }: Holder): AccountReply => ({
  state,
  exists,
  dollars: dollars === null ? null : String(dollars),
  lumens: String(lumens),
});

export const allowanceOf = (limit: number, { count, first }: Recent): Allowance => ({
  limit,
  left: Math.max(0, limit - count),
  nextAt: first === null ? null : first + DAY,
});

const earliest = (a: number | null, b: number | null) =>
  a === null || b === null ? (a ?? b) : Math.min(a, b);
