import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { dollars, formatAmount, formatDollars, MAX_UNITS, parseAmount } from "../src/index.js";

describe("money", () => {
  it("round trips every amount Stellar can hold", () => {
    fc.assert(
      fc.property(fc.bigInt({ min: 0n, max: MAX_UNITS }), (units) => {
        expect(parseAmount(formatAmount(units))).toBe(units);
      }),
    );
  });

  it("parses plain decimals", () => {
    expect(parseAmount("0")).toBe(0n);
    expect(parseAmount("12.5")).toBe(125_000_000n);
    expect(parseAmount("0.0000001")).toBe(1n);
    expect(parseAmount("922337203685.4775807")).toBe(MAX_UNITS);
  });

  it.each([
    "",
    "-1",
    "+1",
    "1e3",
    "01",
    "1.",
    ".5",
    "1.00000001",
    " 1",
    "1 ",
    "0x10",
    "NaN",
    "1,000",
  ])("rejects %j", (text) => {
    expect(() => parseAmount(text)).toThrow("plain decimal");
  });

  it("rejects amounts Stellar cannot hold", () => {
    expect(() => parseAmount("922337203685.4775808")).toThrow("larger");
    expect(() => formatAmount(-1n)).toThrow("negative");
    expect(() => dollars(MAX_UNITS)).toThrow("larger");
  });

  it("shows dollars without rounding up", () => {
    expect(formatDollars(dollars(1_412n) + 5_000_000n)).toBe("$1,412.50");
    expect(formatDollars(dollars(7n))).toBe("$7");
    expect(formatDollars(9_999_999n)).toBe("$0.99");
    expect(formatDollars(dollars(1_234_567n))).toBe("$1,234,567");
  });
});
