import { copy } from "@/content/copy";
import styles from "./testnet-mark.module.css";

const { stamp, text } = copy.site.testnet;

/** Stamped on every screen that shows money, because none of it is real. */
export function TestnetMark({
  brief = false,
  className = "",
}: {
  /** Only the stamp, where there is no room for the sentence. */
  brief?: boolean;
  className?: string;
}) {
  return (
    <p className={`${styles.mark} ${className}`}>
      <span className={styles.stamp}>{stamp}</span>
      <span className={brief ? "sr-only" : undefined}>{text}</span>
    </p>
  );
}
