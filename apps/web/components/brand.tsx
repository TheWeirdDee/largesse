import Link from "next/link";
import { copy } from "@/content/copy";

/** The name with a brick coin for a full stop. */
export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`display inline-flex items-baseline ${className}`}>
      {copy.site.name}
      <span
        aria-hidden="true"
        className="ml-[0.06em] inline-block size-[0.2em] rounded-full bg-brick"
      />
    </span>
  );
}

export function HomeLink({ className = "" }: { className?: string }) {
  return (
    <Link href="/" className={`inline-flex min-h-11 items-center ${className}`}>
      <Wordmark className="text-[1.7rem]" />
    </Link>
  );
}
