import { describe, expect, it, onTestFinished, vi } from "vitest";
import { ChainError, follow, type Outcome } from "../src/chain.js";

const PREPARED = { hash: "h", envelope: "e" };

/** Follows one transaction with a clock that only moves while it waits. */
async function run(
  send: (count: number) => void,
  outcome: (secondsPassed: number) => Outcome,
  { fresh = true, forSeconds = Number.POSITIVE_INFINITY } = {},
) {
  const start = Date.now();
  let passed = 0;
  const clock = vi.spyOn(Date, "now").mockImplementation(() => start + passed);
  onTestFinished(() => clock.mockRestore());
  let sent = 0;
  let asked = 0;
  const troubles: unknown[] = [];
  const answer = await follow(
    {
      send: async () => send(++sent),
      outcome: async () => {
        asked++;
        return outcome(passed / 1000);
      },
    },
    PREPARED,
    {
      fresh,
      pause: async (ms) => {
        passed += ms;
      },
      goOn: () => passed < forSeconds * 1000,
      onTrouble: (error) => troubles.push(error),
    },
  );
  return { answer, sent, asked, troubles, seconds: passed / 1000 };
}

const DONE: Outcome = { state: "confirmed", ledger: 1, closed: [], skipped: [] };
const lost = () => {
  throw new ChainError("The connection went away");
};
const tooLate = () => {
  throw new ChainError("Not accepted: txTooLate", true);
};

describe("following a transaction", () => {
  it("drops one that was turned away before any copy went out", async () => {
    const { answer, asked } = await run(tooLate, () => DONE);
    expect(answer).toEqual({ state: "dropped" });
    expect(asked).toBe(0);
  });

  it("never reads success or failure into an error", async () => {
    const { answer, troubles } = await run(lost, (at) => (at < 100 ? lost() : DONE));
    expect(answer).toEqual(DONE);
    expect(troubles.length).toBeGreaterThan(3);
  });

  it("asks what became of a stored one before it sends a copy", async () => {
    const { answer, sent } = await run(tooLate, () => DONE, { fresh: false });
    expect(answer).toEqual(DONE);
    expect(sent).toBe(0);
  });

  it("sends a copy every ten seconds while the network hasn't got it", async () => {
    const { sent, seconds } = await run(
      () => {},
      (at) => (at < 60 ? { state: "pending" } : { state: "dropped" }),
    );
    expect(seconds).toBeGreaterThanOrEqual(60);
    expect(sent).toBe(6);
  });

  it("asks less often when the node itself has stopped, and stops when told to", async () => {
    const { answer, asked } = await run(
      () => {},
      () => ({ state: "pending" }),
      {
        forSeconds: 3600,
      },
    );
    expect(answer).toBeNull();
    expect(asked).toBeLessThan(600);
  });
});
