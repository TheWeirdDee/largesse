import { dollars } from "@largesse/core";
import { type BudgetReply, MAX_BUDGET, MAX_GUESTS, MIN_BUDGET } from "@largesse/core/wire";
import { type Chain, ChainError, type Sponsored } from "./chain.js";
import { messageOf, Refused } from "./errors.js";
import { Shared } from "./limits.js";
import { log } from "./log.js";
import type { Store } from "./store.js";

const DAY = 24 * 60 * 60 * 1000;
const AN_HOUR = 3600;
/** Each one costs a fee of about 0.035 test lumens. */
export const SPONSORED_PER_DAY = 1000;
/** A guest needs one for each party. The rest is for budgets that never got through. */
export const SPONSORED_PER_ACCOUNT = 12;

/**
 * Pays the network's fee for guests who came with a passkey and no lumens. The guest's approval
 * covers the deposit, the party and everything else, so all we decide is whether to pay.
 */
export class Sponsor {
  readonly #opening = new Shared<BudgetReply>();

  constructor(
    private readonly store: Store,
    private readonly chain: Chain,
  ) {}

  /** Repeating it finds the same budget, and never opens or pays for a second one. */
  openBudget(code: string, budget: Omit<Sponsored, "party">): Promise<BudgetReply> {
    const party = this.store.party(code);
    if (!party) throw new Refused("missing");
    // Demo budgets are ours, and are opened another way.
    if (party.demo) throw new Refused("budget");
    if (budget.deposit < dollars(MIN_BUDGET) || budget.deposit > dollars(MAX_BUDGET)) {
      throw new Refused("budget");
    }
    const wanted = { ...budget, party: party.contract };
    const channel = this.chain.budgetAddress(wanted);
    return this.#opening.run(channel, () => this.#open(code, channel, wanted));
  }

  async #open(code: string, channel: string, budget: Sponsored): Promise<BudgetReply> {
    try {
      // The code behind the address decides what we'd be paying for, so only known code counts.
      const { state, dollars: held } = await this.chain.holder(budget.funder);
      if (state !== "ready" || held === null) throw new Refused("receive");
      const { budgets } = await this.chain.budgets([channel]);
      if (budgets.has(channel)) return reply(channel, budget.deposit, null);
      const status = this.store.party(code)?.status;
      if (status !== "open" && status !== "paused") throw new Refused("closed");
      // They couldn't join any more, and would wait 12 hours to get their money out again.
      if (this.store.countGuests(code) >= MAX_GUESTS) throw new Refused("full");
      if (held < budget.deposit) throw new Refused("budget");
      this.#count(channel, budget.funder);
      const { contract, hash } = await this.chain.openSponsoredBudget(budget);
      return reply(contract, budget.deposit, hash);
    } catch (error) {
      if (error instanceof Refused) throw error;
      log("couldn't open a sponsored budget", { code, error: messageOf(error) });
      // Stellar turned it down for good: the approval doesn't fit, or it has run out.
      throw new Refused(error instanceof ChainError && error.final ? "signature" : "network");
    }
  }

  /** Counted before anything is sent, so budgets that keep failing don't cost for ever. */
  #count(channel: string, funder: string) {
    if (this.store.hasSponsored(channel)) return;
    const since = Date.now() - DAY;
    if (
      this.store.countSponsored(since) >= SPONSORED_PER_DAY ||
      this.store.countSponsored(since, funder) >= SPONSORED_PER_ACCOUNT
    ) {
      throw new Refused("busy", AN_HOUR);
    }
    this.store.addSponsored(channel, funder);
  }
}

const reply = (channel: string, deposit: bigint, hash: string | null): BudgetReply => ({
  channel,
  deposit: String(deposit),
  hash,
});
