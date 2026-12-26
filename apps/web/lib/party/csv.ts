import { formatAmount } from "@largesse/core/money";
import { copy } from "@/content/copy";
import type { Guest } from "./types";
import { publicName } from "./views";

/** Quotes a cell, and defuses text a spreadsheet would run as a formula. */
export function csvCell(text: string): string {
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** The register as a file, with full amounts and addresses and one line for each guest. */
export function registerCsv(guests: Guest[]): string {
  const { columns, matches, differs, pending } = copy.register;
  const cells: Record<keyof typeof columns, (guest: Guest) => string> = {
    guest: publicName,
    place: (guest) => (guest.hidden ? "" : (guest.place ?? "")),
    sprayed: (guest) => formatAmount(guest.sprayed),
    paid: (guest) => (guest.paid === null ? "" : formatAmount(guest.paid)),
    returned: (guest) => (guest.returned === null ? "" : formatAmount(guest.returned)),
    budget: (guest) => guest.channel,
    settlement: (guest) => guest.settlementHash ?? "",
    check: (guest) =>
      guest.paid === null ? pending : guest.paid === guest.sprayed ? matches : differs,
  };
  const keys = Object.keys(columns) as (keyof typeof columns)[];
  const rows = guests.map((guest) => keys.map((key) => cells[key](guest)));
  return [keys.map((key) => columns[key]), ...rows]
    .map((row) => row.map(csvCell).join(","))
    .join("\r\n");
}
