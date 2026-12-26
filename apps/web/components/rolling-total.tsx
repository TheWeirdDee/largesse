import { formatDollars } from "@largesse/core/money";
import styles from "./rolling-total.module.css";

const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];

/** A dollar total whose digits roll like a counter. Screen readers get the plain number. */
export function RollingTotal({ amount, className = "" }: { amount: bigint; className?: string }) {
  const text = formatDollars(amount);
  return (
    <span className={`${styles.total} ${className}`}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" className={styles.row}>
        {[...text].map((char, i) => {
          const place = text.length - i;
          return /\d/.test(char) ? (
            <span key={place} className={styles.window}>
              <span className={styles.reel} style={{ translate: `0 ${-Number(char) * 10}%` }}>
                {DIGITS.map((digit) => (
                  <span key={digit}>{digit}</span>
                ))}
              </span>
            </span>
          ) : (
            <span key={`mark-${place}`}>{char}</span>
          );
        })}
      </span>
    </span>
  );
}
