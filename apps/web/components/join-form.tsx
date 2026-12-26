"use client";

import { ArrowRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { copy } from "@/content/copy";
import { CODE_LENGTH, cleanCode } from "@/lib/party/codes";

/** Takes a party code to its invitation. */
export function JoinForm({ className = "" }: { className?: string }) {
  const id = useId();
  const router = useRouter();
  const [code, setCode] = useState("");
  const [wrong, setWrong] = useState(false);
  const { code: label, join, codeInvalid } = copy.landing.hero;

  return (
    <form
      noValidate
      className={className}
      onSubmit={(event) => {
        event.preventDefault();
        if (code.length === CODE_LENGTH) router.push(`/p/${code}`);
        else setWrong(true);
      }}
    >
      <label htmlFor={id} className="small-print font-[620]">
        {label}
      </label>
      <div className="flex max-w-64 items-end border-b-2 border-current/60 focus-within:border-current">
        <input
          id={id}
          value={code}
          onChange={(event) => {
            setCode(cleanCode(event.target.value));
            setWrong(false);
          }}
          placeholder="ABC234"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          aria-invalid={wrong}
          aria-describedby={wrong ? `${id}-error` : undefined}
          className="min-h-12 w-full min-w-0 bg-transparent text-2xl font-[720] tracking-[0.08em] placeholder:text-current/40 focus-visible:shadow-none focus-visible:outline-none"
        />
        <button
          type="submit"
          aria-label={join}
          className="grid size-12 shrink-0 place-items-center transition-transform hover:translate-x-1"
        >
          <ArrowRight aria-hidden="true" />
        </button>
      </div>
      {wrong ? (
        <p id={`${id}-error`} role="alert" className="small-print mt-2 font-[620]">
          {codeInvalid}
        </p>
      ) : null}
    </form>
  );
}
