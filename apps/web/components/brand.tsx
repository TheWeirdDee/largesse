import Link from "next/link";
import { copy } from "@/content/copy";

/** A falling note, drawn small. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 32" aria-hidden="true" className={className}>
      <g transform="rotate(-14 20 16)">
        <rect x="3" y="7" width="34" height="18" rx="2.5" fill="#f0b93a" />
        <path d="M8 7h3v18H8zM29 7h3v18h-3z" fill="#c5421e" />
        <circle cx="20" cy="16" r="5" fill="#07231a" />
      </g>
    </svg>
  );
}

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <Link href="/" className={`inline-flex items-center gap-2 font-display text-2xl ${className}`}>
      <Mark className="h-7 w-auto" />
      {copy.site.name}
    </Link>
  );
}

export function WovenTrim({ className = "h-2.5" }: { className?: string }) {
  return <div aria-hidden="true" className={`woven no-print shrink-0 ${className}`} />;
}
