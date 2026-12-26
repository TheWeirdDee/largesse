import { copy } from "@/content/copy";
import { explorerTransaction, shorten } from "@/lib/network";
import { isPreview } from "@/lib/party/client";

/** Links real transactions. Without any it says why, and never shows a stand-in hash. */
export function TransactionLinks({
  hashes,
  className = "",
}: {
  hashes: string[];
  className?: string;
}) {
  if (hashes.length === 0) {
    return isPreview ? <p className={className}>{copy.site.noTransaction}</p> : null;
  }
  return (
    <ul className={className}>
      {hashes.map((hash) => (
        <li key={hash}>
          <a
            href={explorerTransaction(hash)}
            target="_blank"
            rel="noreferrer"
            className="font-medium underline underline-offset-4"
          >
            {copy.site.transaction} {shorten(hash)}
          </a>
        </li>
      ))}
    </ul>
  );
}
