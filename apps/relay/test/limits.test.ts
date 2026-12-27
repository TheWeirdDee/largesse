import { describe, expect, it } from "vitest";
import { Limiter, networkOf } from "../src/limits.js";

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

  it("still limits someone while it forgets the many it no longer needs", () => {
    let now = 0;
    const limiter = new Limiter(1, 0.001, () => now);
    limiter.take("busy");
    for (let i = 0; i < 20_001; i++) limiter.take(`visitor-${i}`);
    now += 61_000;
    expect(limiter.take("busy")).toBe(false);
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
