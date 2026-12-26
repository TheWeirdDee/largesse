"use client";

import { dollars } from "@largesse/core/money";
import { useId } from "react";
import { copy } from "@/content/copy";
import { type Denomination, denominations } from "@/lib/notes";
import { Note } from "./note";

/** Chooses which note is on top of the stack. A radio group, so arrow keys work. */
export function NotePicker({
  value,
  left,
  onChange,
  className = "",
}: {
  value: Denomination;
  /** What the budget still covers. Notes above it can't be picked. */
  left: bigint;
  onChange: (denomination: Denomination) => void;
  className?: string;
}) {
  const name = useId();
  return (
    <fieldset className={className}>
      <legend className="sr-only">{copy.notes.choose}</legend>
      <div className="grid grid-cols-4 items-end gap-1.5 sm:gap-2.5">
        {denominations.map((denomination) => {
          const amount = `$${denomination}`;
          const short = dollars(BigInt(denomination)) > left;
          return (
            <label
              key={denomination}
              title={short ? copy.notes.tooMuch(amount) : undefined}
              className="group relative flex min-h-16 cursor-pointer flex-col items-center justify-end gap-1.5 rounded-slip px-1 pt-2 pb-1.5 has-checked:bg-current/12 has-disabled:cursor-not-allowed has-disabled:opacity-40 has-focus-visible:outline-3 has-focus-visible:outline-offset-1 has-focus-visible:outline-current"
            >
              <input
                type="radio"
                name={name}
                value={denomination}
                checked={value === denomination}
                disabled={short}
                onChange={() => onChange(denomination)}
                className="sr-only"
              />
              <span className="flex h-9 w-full items-end justify-center transition-transform duration-200 ease-paper group-has-checked:-translate-y-1 group-hover:-translate-y-0.5">
                <Note
                  denomination={denomination}
                  className={denomination === 1 ? "w-9" : "w-full max-w-19"}
                />
              </span>
              <span className="text-sm font-[650] leading-none tabular-nums">{amount}</span>
              <span
                aria-hidden="true"
                className="h-[3px] w-6 rounded-full bg-current opacity-0 group-has-checked:opacity-100"
              />
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
