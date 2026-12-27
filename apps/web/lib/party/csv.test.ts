import { dollars } from "@largesse/core/money";
import { describe, expect, it } from "vitest";
import { csvCell, registerCsv } from "./csv";
import type { Guest, Party } from "./types";

const guest: Guest = {
  id: "1",
  name: 'Ada "Queen", O',
  place: "Houston",
  hidden: false,
  channel: "CABC",
  deposit: dollars(50n),
  sprayed: dollars(26n),
  state: "closed",
  paid: dollars(26n),
  returned: dollars(24n),
  remaining: 0n,
  openHash: null,
  settlementHash: "abc",
};
/** A party that paid out what its budgets gave, less what its contract is holding. */
const party = (guests: Guest[], held: bigint): Party => {
  const collected = guests.reduce((sum, { paid }) => sum + (paid ?? 0n), 0n);
  return {
    code: "BKT4WX",
    name: "Mama turns 60",
    celebrantName: "Mama",
    celebrantAddress: "G",
    hostName: "Kemi",
    date: null,
    demo: false,
    status: "partial",
    contract: "C",
    createHash: null,
    guests,
    recent: [],
    settlement: { hashes: ["abc"], received: collected - held, held },
    here: [],
  };
};
const lines = (...guests: Guest[]) => registerCsv(party(guests, 0n), guests).split("\r\n");

describe("register export", () => {
  it("quotes commas and quotes", () => {
    expect(csvCell('Ada "Queen", O')).toBe('"Ada ""Queen"", O"');
  });

  it("stops a guest's name from running as a formula", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
  });

  it("writes exact amounts", () => {
    expect(lines(guest)).toEqual([
      "Guest,Place,Budget,Sprayed,Collected,Returned,Still in budget,Budget contract,Settlement,Check",
      '"Ada ""Queen"", O",Houston,50.0000000,26.0000000,26.0000000,24.0000000,0.0000000,CABC,abc,Complete',
    ]);
  });

  it("keeps hidden names hidden", () => {
    const [, row] = lines({ ...guest, hidden: true });
    expect(row).toMatch(/^A guest,,50\.0000000,.*,CABC,abc,Complete$/);
  });

  it("shows a payout that differs, and one that hasn't happened", () => {
    expect(lines({ ...guest, paid: dollars(25n) })[1]).toContain("Doesn't match");
    const open = { ...guest, paid: null, returned: null, remaining: null, settlementHash: null };
    expect(lines(open)[1]).toContain(",26.0000000,,,,CABC,,Not settled yet");
  });

  it("doesn't call a budget complete while the celebrant's part is held", () => {
    const [, row] = registerCsv(party([guest], dollars(26n)), [guest]).split("\r\n");
    expect(row).toContain(",26.0000000,24.0000000,0.0000000,CABC,abc,Payout waiting");
  });

  it("doesn't call a budget complete while a refund waits in it", () => {
    const bounced: Guest = {
      ...guest,
      state: "refund_pending",
      returned: 0n,
      remaining: dollars(24n),
    };
    expect(lines(bounced)[1]).toContain(",0.0000000,24.0000000,CABC,abc,Refund waiting");
  });
});
