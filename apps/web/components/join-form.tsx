"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { copy } from "@/content/copy";
import { CODE_LENGTH, cleanCode } from "@/lib/party/codes";
import { Button } from "./button";

export function JoinForm() {
  const id = useId();
  const router = useRouter();
  const [code, setCode] = useState("");
  const [wrong, setWrong] = useState(false);

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (code.length === CODE_LENGTH) router.push(`/p/${code}`);
        else setWrong(true);
      }}
    >
      <label htmlFor={id} className="font-medium text-mist">
        {copy.landing.joinLabel}
      </label>
      <div className="mt-1.5 flex max-w-xs gap-2">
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
          className="min-h-12 w-full min-w-0 rounded-note border-2 border-ivory/45 bg-night/60 px-3 text-lg font-semibold tracking-[0.18em] text-ivory placeholder:text-mist/60"
        />
        <Button type="submit" tone="outlineDark">
          {copy.landing.join}
        </Button>
      </div>
      {wrong ? (
        <p id={`${id}-error`} role="alert" className="mt-1.5 font-medium text-gold">
          {copy.landing.codeInvalid}
        </p>
      ) : null}
    </form>
  );
}
