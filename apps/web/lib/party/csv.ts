import { formatAmount } from "@largesse/core/money";
import { copy } from "@/content/copy";
import { checkOf, payoutWaits } from "./books";
import type { Guest, Party } from "./types";
import { publicName } from "./views";

/** Quotes a cell, and defuses text a spreadsheet would run as a formula. */
export function csvCell(text: string): string {
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** The register as a file, with full amounts and addresses and one line for each guest. */
export function registerCsv(party: Party, guests: Guest[]): string {
  const { columns } = copy.register;
  const waits = payoutWaits(party);
  const amount = (units: bigint | null) => (units === null ? "" : formatAmount(units));
  const cells: Record<keyof typeof columns, (guest: Guest) => string> = {
    guest: publicName,
    place: (guest) => (guest.hidden ? "" : (guest.place ?? "")),
    deposit: (guest) => formatAmount(guest.deposit),
    sprayed: (guest) => formatAmount(guest.sprayed),
    paid: (guest) => amount(guest.paid),
    returned: (guest) => amount(guest.returned),
    remaining: (guest) => amount(guest.remaining),
    budget: (guest) => guest.channel,
    settlement: (guest) => guest.settlementHash ?? "",
    check: (guest) => copy.register[checkOf(guest, waits)],
  };
  const keys = Object.keys(columns) as (keyof typeof columns)[];
  const rows = guests.map((guest) => keys.map((key) => cells[key](guest)));
  return [keys.map((key) => columns[key]), ...rows]
    .map((row) => row.map(csvCell).join(","))
    .join("\r\n");
}
