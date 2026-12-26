import { dollars } from "@largesse/core/money";
import { describe, expect, it } from "vitest";
import { csvCell, registerCsv } from "./csv";
import type { Guest } from "./types";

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
  openHash: null,
  settlementHash: "abc",
};
const lines = (...guests: Guest[]) => registerCsv(guests).split("\r\n");

describe("register export", () => {
  it("quotes commas and quotes", () => {
    expect(csvCell('Ada "Queen", O')).toBe('"Ada ""Queen"", O"');
  });

  it("stops a guest's name from running as a formula", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
  });

  it("writes exact amounts", () => {
    expect(lines(guest)).toEqual([
      "Guest,Place,Sprayed,Paid,Returned,Budget contract,Settlement,Check",
      '"Ada ""Queen"", O",Houston,26.0000000,26.0000000,24.0000000,CABC,abc,Matches',
    ]);
  });

  it("keeps hidden names hidden", () => {
    const [, row] = lines({ ...guest, hidden: true });
    expect(row).toBe("A guest,,26.0000000,26.0000000,24.0000000,CABC,abc,Matches");
  });

  it("shows a payout that differs, and one that hasn't happened", () => {
    expect(lines({ ...guest, paid: dollars(25n) })[1]).toContain("Doesn't match");
    const open = { ...guest, paid: null, returned: null, settlementHash: null };
    expect(lines(open)[1]).toContain(",26.0000000,,,CABC,,Not settled yet");
  });
});
