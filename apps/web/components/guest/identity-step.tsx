"use client";

import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { copy } from "@/content/copy";
import type { Person } from "@/lib/party/funding";
import { Button } from "../button";
import { Field } from "../field";
import { StepSheet } from "./step";

const words = copy.guest.identity;
const LONGEST = 30;

export function IdentityStep({
  person,
  onBack,
  onNext,
}: {
  person: Person;
  onBack: () => void;
  onNext: (person: Person) => void;
}) {
  const [name, setName] = useState(person.name);
  const [place, setPlace] = useState(person.place ?? "");
  const [asked, setAsked] = useState(false);
  const error =
    name.trim() === "" ? words.missing : name.trim().length > LONGEST ? words.tooLong : null;

  return (
    <StepSheet title={words.title} onBack={onBack}>
      <form
        noValidate
        className="mt-8 space-y-7"
        onSubmit={(event) => {
          event.preventDefault();
          setAsked(true);
          if (!error) onNext({ name: name.trim(), place: place.trim() || null });
        }}
      >
        <Field
          label={words.name}
          value={name}
          error={asked ? error : null}
          placeholder={words.namePlaceholder}
          autoComplete="name"
          maxLength={LONGEST}
          onChange={(event) => setName(event.target.value)}
        />
        <Field
          label={words.place}
          value={place}
          placeholder={words.placePlaceholder}
          autoComplete="address-level2"
          maxLength={LONGEST}
          onChange={(event) => setPlace(event.target.value)}
        />
        <p className="text-ink-soft">{words.privacy}</p>
        <Button type="submit" className="w-full">
          {words.next}
          <ArrowRight aria-hidden="true" className="size-5" />
        </Button>
      </form>
    </StepSheet>
  );
}
