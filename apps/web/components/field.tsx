import type { ComponentProps, ReactNode } from "react";
import { useId } from "react";

/** A labelled line to write on, with a hint and an error wired up for screen readers. */
export function Field({
  label,
  hint,
  error,
  after,
  className = "",
  ...input
}: ComponentProps<"input"> & {
  label: string;
  hint?: string | undefined;
  error?: string | null;
  after?: ReactNode;
}) {
  const id = useId();
  const described = [hint ? `${id}-hint` : "", error ? `${id}-error` : ""].join(" ").trim();
  return (
    <div>
      <label htmlFor={id} className="block font-[650]">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={described || undefined}
        className={`mt-1 min-h-14 w-full rounded-none border-0 border-b-2 border-current bg-transparent px-0 py-2 text-2xl font-[620] tracking-[-0.02em] placeholder:font-[450] placeholder:text-current/45 focus-visible:outline-none focus-visible:shadow-[0_3px_0_var(--color-brick)] aria-invalid:border-brick ${className}`}
        {...input}
      />
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-2 font-[620] text-bad">
          {error}
        </p>
      ) : null}
      {hint ? (
        <p id={`${id}-hint`} className="small-print mt-2 text-ink-soft">
          {hint}
        </p>
      ) : null}
      {after}
    </div>
  );
}
