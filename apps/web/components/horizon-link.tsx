import { copy } from "@/content/copy";
import { horizonTransaction } from "@/lib/network";

/** Next to every link to the explorer, one to Stellar's own record of the same transaction. */
export const HorizonLink = ({ hash, className = "" }: { hash: string; className?: string }) => (
  <a
    href={horizonTransaction(hash)}
    target="_blank"
    rel="noreferrer"
    className={`link inline-flex min-h-11 items-center md:min-h-8 ${className}`}
  >
    {copy.site.horizon}
    <span className="sr-only">{copy.site.opensNew}</span>
  </a>
);
