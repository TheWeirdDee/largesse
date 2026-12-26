import { describe, expect, it } from "vitest";
import { holdsDollar, isAccountAddress } from "./address";
import { DOLLAR } from "./network";

describe("isAccountAddress", () => {
  it("accepts a real account", () => {
    expect(isAccountAddress(DOLLAR.issuer)).toBe(true);
  });

  it("rejects one changed character", () => {
    expect(isAccountAddress(DOLLAR.issuer.replace("GCA7C", "GCA7D"))).toBe(false);
  });

  it.each([
    "",
    "G",
    `S${DOLLAR.issuer.slice(1)}`,
    `${DOLLAR.issuer}A`,
    DOLLAR.issuer.toLowerCase(),
  ])("rejects %j", (text) => {
    expect(isAccountAddress(text)).toBe(false);
  });
});

describe("holdsDollar", () => {
  const line = { asset_code: DOLLAR.code, asset_issuer: DOLLAR.issuer };

  it("needs the right issuer, not just the code", () => {
    expect(holdsDollar({ balances: [{ asset_type: "native" }, line] })).toBe(true);
    expect(holdsDollar({ balances: [{ ...line, asset_issuer: "GOTHER" }] })).toBe(false);
  });

  it("treats an unexpected answer as no", () => {
    expect(holdsDollar(null)).toBe(false);
    expect(holdsDollar({ balances: "none" })).toBe(false);
  });
});
