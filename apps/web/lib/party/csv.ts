import { formatAmount } from "@largesse/core/money";
import { copy } from "@/content/copy";
import { publicName } from "./hall-view";
import type { Guest } from "./types";

/** Quotes a cell, and defuses text a spreadsheet would run as a formula. */
export function csvCell(text: string): string {
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function registerCsv(guests: Guest[]): string {
  const { columns } = copy.register;
  const rows = guests.map((guest, i) => [
    String(i + 1),
    publicName(guest),
    guest.hidden ? "" : (guest.place ?? ""),
    formatAmount(guest.sprayed),
    guest.returned === null ? "" : formatAmount(guest.returned),
    guest.channelId ?? "",
    guest.settlementHash ?? "",
  ]);
  return [Object.values(columns), ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
}
