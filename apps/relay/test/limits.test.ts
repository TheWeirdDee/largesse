import { MAX_GUESTS } from "@largesse/core/wire";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import {
  BUDGETS_PER_DAY,
  DEMOS_PER_DAY,
  GRANTS_PER_DAY,
  GRANTS_PER_NEW_WALLET,
} from "../src/demo.js";
import { ALLOWED, Allowances, AT_ONCE, Doors, Limiter, networkOf, Shared } from "../src/limits.js";
import { PARTIES_PER_DAY } from "../src/parties.js";
import { SPONSORED_PER_DAY } from "../src/sponsor.js";

describe("a limiter", () => {
  it("lets a burst through and then keeps to its pace", () => {
    let now = 0;
    const limiter = new Limiter(3, 2, () => now);
    const take = (count: number) =>
      Array.from({ length: count }, () => limiter.take("a")).filter(Boolean).length;
    expect(take(5)).toBe(3);
    now += 1000;
    expect(take(5)).toBe(2);
    expect(limiter.take("b")).toBe(true);
  });

  it("says how long to wait, and doesn't count what is given back", () => {
    let now = 0;
    const limiter = new Limiter(1, 0.1, () => now);
    expect(limiter.wait("a")).toBe(0);
    limiter.take("a");
    expect(limiter.wait("a")).toBe(10);
    now += 7500;
    expect(limiter.take("a")).toBe(false);
    expect(limiter.wait("a")).toBe(3);
    limiter.giveBack("a");
    expect(limiter.take("a")).toBe(true);
    limiter.giveBack("a");
    limiter.giveBack("a");
    expect([limiter.take("a"), limiter.take("a")]).toEqual([true, false]);
  });

  it("still limits someone while it forgets the many it no longer needs", () => {
    let now = 0;
    const limiter = new Limiter(1, 0.001, () => now);
    limiter.take("busy");
    for (let i = 0; i < 20_001; i++) limiter.take(`visitor-${i}`);
    now += 61_000;
    expect(limiter.take("busy")).toBe(false);
  });
});

describe("a visitor's share of the day", () => {
  it.each([
    ["party", PARTIES_PER_DAY],
    ["demo", DEMOS_PER_DAY],
    ["demoBudget", BUDGETS_PER_DAY],
    ["walletGrant", GRANTS_PER_DAY],
    ["sponsored", SPONSORED_PER_DAY],
  ] as const)("leaves half of every %s for the others", (kind, everybody) => {
    const start = Date.now();
    let passed = 0;
    const clock = vi.spyOn(Date, "now").mockImplementation(() => start + passed);
    onTestFinished(() => clock.mockRestore());
    const allowances = new Allowances();
    let got = 0;
    for (; passed < 24 * 3_600_000; passed += 5000) if (allowances.take(kind, "greedy")) got++;
    expect(got).toBeGreaterThanOrEqual(ALLOWED[kind][0]);
    expect(got).toBeLessThanOrEqual(everybody / 2);
    expect(allowances.take(kind, "somebody else")).toBe(true);
  });

  it("is enough for a full party where everybody comes with a new wallet", () => {
    expect(GRANTS_PER_DAY).toBeGreaterThanOrEqual(MAX_GUESTS * GRANTS_PER_NEW_WALLET);
  });
});

describe("a line for the network", () => {
  it("turns people away when it's long, and lets them in once it moves", async () => {
    const doors = new Doors();
    let open = () => {};
    const slow = new Promise<void>((resolve) => {
      open = resolve;
    });
    const line = Array.from({ length: AT_ONCE.party }, () => doors.through("party", () => slow));
    const late = doors.through("party", () => slow);
    await expect(late).rejects.toMatchObject({ reason: "busy", retryAfter: 20 });
    // Another kind of work has a line of its own.
    await expect(doors.through("join", async () => "in")).resolves.toBe("in");
    open();
    await Promise.all(line);
    const fails = async () => {
      throw new Error("no luck");
    };
    for (let i = 0; i <= AT_ONCE.party; i++) {
      await expect(doors.through("party", fails)).rejects.toThrow("no luck");
    }
    await expect(doors.through("party", async () => "in")).resolves.toBe("in");
  });

  it("does the same thing once for everybody who asks at the same moment", async () => {
    const shared = new Shared<number>();
    let times = 0;
    const work = async () => ++times;
    expect(await Promise.all([1, 2, 3].map(() => shared.run("a", work)))).toEqual([1, 1, 1]);
    expect(await shared.run("a", work)).toBe(2);
  });
});

describe("who a request counts against", () => {
  it.each([
    ["203.0.113.9", "203.0.113.9"],
    [" 203.0.113.9 ", "203.0.113.9"],
    ["::ffff:203.0.113.9", "203.0.113.9"],
    ["2001:db8:0:7:1:2:3:4", "2001:db8:0:7"],
    ["2001:db8:0:7:ffff::1", "2001:db8:0:7"],
    ["2001:0DB8::1", "2001:db8:0:0"],
    ["::1", "0:0:0:0"],
    ["203.0.113.9, 10.0.0.1", "unknown"],
    ["", "unknown"],
  ])("reads %j as %s", (address, network) => {
    expect(networkOf(address)).toBe(network);
  });
});
