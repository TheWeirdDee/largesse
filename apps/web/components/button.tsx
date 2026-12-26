import Link from "next/link";
import type { ComponentProps } from "react";

const base =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-note px-5 py-2.5 text-center font-semibold leading-tight transition-[background-color,translate] active:translate-y-px disabled:opacity-55";

const tones = {
  gold: "bg-gold text-ink hover:bg-[#ffd062]",
  forest: "bg-forest text-ivory hover:bg-leaf",
  coral: "bg-coral text-ivory hover:bg-coral-deep",
  outline: "border-2 border-current hover:bg-ink/6",
  outlineDark: "border-2 border-ivory/60 text-ivory hover:border-ivory hover:bg-ivory/10",
};

export type Tone = keyof typeof tones;

export function buttonClass(tone: Tone, className = "") {
  return `${base} ${tones[tone]} ${className}`;
}

export function Button({
  tone = "forest",
  className,
  type = "button",
  ...rest
}: ComponentProps<"button"> & { tone?: Tone }) {
  return <button type={type} className={buttonClass(tone, className)} {...rest} />;
}

export function ButtonLink({
  tone = "forest",
  className,
  ...rest
}: ComponentProps<typeof Link> & { tone?: Tone }) {
  return <Link className={buttonClass(tone, className)} {...rest} />;
}
