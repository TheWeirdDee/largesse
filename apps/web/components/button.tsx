import Link from "next/link";
import type { ComponentProps } from "react";

const base =
  "group/button relative inline-flex items-center justify-center gap-2.5 rounded-slip text-center text-[1.0625rem] font-[650] leading-tight transition-[background-color,color,translate,box-shadow] duration-150 active:translate-y-[2px] disabled:opacity-50 disabled:active:translate-y-0";

/** Cream and ink carry the main actions. Brick is kept for ending things. */
const tones = {
  cream:
    "bg-paper text-ink shadow-[0_3px_0_#b9ae88] hover:bg-paper-light active:shadow-[0_1px_0_#b9ae88]",
  ink: "bg-olive-dark text-paper-light shadow-[0_3px_0_#0b0e08] hover:bg-olive active:shadow-[0_1px_0_#0b0e08]",
  brick:
    "bg-brick text-paper-light shadow-[0_3px_0_#5d1a13] hover:bg-brick-deep active:shadow-[0_1px_0_#5d1a13]",
  line: "border-2 border-current/55 hover:border-current hover:bg-current/8",
  bare: "underline decoration-[0.09em] underline-offset-4 hover:decoration-[0.18em]",
};

export type Tone = keyof typeof tones;

const sizes = {
  normal: "min-h-13 px-6 py-3",
  small: "min-h-11 px-4 py-2",
};

export type Size = keyof typeof sizes;

export function buttonClass(tone: Tone, className = "", size: Size = "normal") {
  return `${base} ${tones[tone]} ${sizes[tone === "bare" ? "small" : size]} ${className}`;
}

export function Button({
  tone = "ink",
  size,
  className,
  type = "button",
  ...rest
}: ComponentProps<"button"> & { tone?: Tone; size?: Size }) {
  return <button type={type} className={buttonClass(tone, className, size)} {...rest} />;
}

export function ButtonLink({
  tone = "ink",
  size,
  className,
  ...rest
}: ComponentProps<typeof Link> & { tone?: Tone; size?: Size }) {
  return <Link className={buttonClass(tone, className, size)} {...rest} />;
}
