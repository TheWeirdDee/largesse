import type { BudgetReply } from "@largesse/core/wire";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fundDemoSeat } from "./opening";
import { RelayError, relay } from "./relay";
// Opening a budget loads this on first use. Loaded here, that doesn't count as the test's own time.
import "../stellar/budgets";

const party = { code: "BKT4WX", name: "Bisi turns 60" };
const person = { name: "Ada", place: null };

afterEach(() => vi.restoreAllMocks());

describe("asking for a demo budget", () => {
  it("asks for the same one again when the answer got lost", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const reply: BudgetReply = { channel: "C", deposit: "2000000000", hash: "h" };
    const ask = vi
      .spyOn(relay, "fundDemoGuest")
      .mockRejectedValueOnce(new RelayError("unreachable"))
      .mockResolvedValue(reply);
    await expect(fundDemoSeat(party, "0", person)).rejects.toThrow("unreachable");
    const slip = await fundDemoSeat(party, "0", person);
    await fundDemoSeat(party, "1", person);
    const keys = ask.mock.calls.map(([, key]) => key);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
    expect(slip).toMatchObject({ channel: "C", demo: true, seat: "0" });
    // The next budget in the same place is a new one.
    await fundDemoSeat(party, "0", person);
    expect(ask.mock.calls[3]?.[1]).not.toBe(keys[0]);
  });
});

describe("a server that has enough to do", () => {
  it("is asked again when it said", async () => {
    const headers = { "retry-after": "864" };
    vi.spyOn(globalThis, "fetch").mockImplementation(
      async () => new Response('{"error":"slow"}', { status: 429, headers }),
    );
    await expect(relay.startDemo("t")).rejects.toMatchObject({ reason: "slow", wait: 864 });
    vi.mocked(fetch).mockImplementation(
      async () => new Response('{"error":"network"}', { status: 502 }),
    );
    await expect(relay.startDemo("t")).rejects.toMatchObject({ reason: "network", wait: null });
  });
});
