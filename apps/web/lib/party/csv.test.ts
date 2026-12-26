import { dollars } from "@largesse/core/money";
import { describe, expect, it } from "vitest";
import { csvCell, registerCsv } from "./csv";
import type { Guest } from "./types";

const guest: Guest = {
  id: "1",
  name: 'Ada "Queen", O',
  place: "Houston",
  hidden: false,
  deposit: dollars(50n),
  sprayed: dollars(26n),
  returned: dollars(24n),
  close: "closed",
  channelId: "CABC",
  openHash: null,
  settlementHash: "abc",
  verified: true,
};

describe("register export", () => {
  it("quotes commas and quotes", () => {
    expect(csvCell('Ada "Queen", O')).toBe('"Ada ""Queen"", O"');
  });

  it("stops a guest's name from running as a formula", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
  });

  it("writes exact amounts and keeps hidden names hidden", () => {
    const lines = registerCsv([guest, { ...guest, hidden: true }]).split("\r\n");
    expect(lines[1]).toBe('1,"Ada ""Queen"", O",Houston,26.0000000,24.0000000,CABC,abc');
    expect(lines[2]).toBe("2,A guest,,26.0000000,24.0000000,CABC,abc");
  });
});
