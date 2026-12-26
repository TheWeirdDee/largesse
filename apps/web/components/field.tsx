import type { ComponentProps, ReactNode } from "react";
import { useId } from "react";

/** A labelled input with a hint and an error, wired up for screen readers. */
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
      <label htmlFor={id} className="block text-lg font-semibold">
        {label}
      </label>
      {hint ? (
        <p id={`${id}-hint`} className="text-quiet">
          {hint}
        </p>
      ) : null}
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={described || undefined}
        className={`mt-2 min-h-13 w-full rounded-note border-2 border-ink/45 bg-sheet px-3.5 text-lg placeholder:text-quiet/70 hover:border-ink/70 aria-invalid:border-coral ${className}`}
        {...input}
      />
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-1.5 font-semibold text-coral-deep">
          {error}
        </p>
      ) : null}
      {after}
    </div>
  );
}
