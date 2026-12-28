import { describe, expect, it } from "vitest";
import { policyFor } from "./policy";

const rulesOf = (policy: string) =>
  new Map(
    policy.split("; ").map((rule) => {
      const [name = "", ...sources] = rule.split(" ");
      return [name, sources];
    }),
  );

describe("the content security policy", () => {
  const rules = rulesOf(policyFor("abc", "https://relay.test", false));

  it("runs only the scripts of this very answer", () => {
    expect(rules.get("script-src")).toEqual(["'nonce-abc'", "'strict-dynamic'"]);
    expect(rules.get("object-src")).toEqual(["'none'"]);
    expect(rules.get("base-uri")).toEqual(["'none'"]);
  });

  it("talks to our server, Stellar and nobody else", () => {
    expect(rules.get("connect-src")).toEqual([
      "'self'",
      "https://relay.test",
      "wss://relay.test",
      "https://soroban-testnet.stellar.org",
      "https://horizon-testnet.stellar.org",
      "https://friendbot.stellar.org",
    ]);
  });

  it("is looser only while developing", () => {
    expect(policyFor("abc", "http://localhost:8787", true)).toContain("'unsafe-eval'");
    expect([...rules.values()].flat()).not.toContain("'unsafe-eval'");
  });
});
