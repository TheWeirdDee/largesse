import { describe, expect, it } from "vitest";
import { isAccountAddress, isContractAddress } from "./address";
import { NETWORK } from "./network";

describe("addresses", () => {
  it("accepts real ones of the right kind", () => {
    expect(isAccountAddress(NETWORK.testCelebrant)).toBe(true);
    expect(isContractAddress(NETWORK.token)).toBe(true);
    expect(isAccountAddress(NETWORK.token)).toBe(false);
    expect(isContractAddress(NETWORK.testCelebrant)).toBe(false);
  });

  it("catches one wrong character", () => {
    const typo = NETWORK.testCelebrant.replace("DRJT", "DRJU");
    expect(isAccountAddress(typo)).toBe(false);
  });

  it.each(["", "G", "GABC", `${NETWORK.testCelebrant}A`, NETWORK.testCelebrant.toLowerCase()])(
    "refuses %j",
    (text) => expect(isAccountAddress(text)).toBe(false),
  );
});
