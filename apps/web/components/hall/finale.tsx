import { copy } from "@/content/copy";
import { Poster } from "../poster";
import styles from "./finale.module.css";

const words = copy.hall;

/** The last picture of the night. It appears only after Stellar has confirmed everything. */
export function Finale({
  celebrant,
  guests,
  transactions,
}: {
  celebrant: string;
  guests: number;
  transactions: number;
}) {
  return (
    <div className={`${styles.finale} ground-brick`}>
      <div aria-hidden="true" className={`${styles.sun} worn`} />
      <Poster text={words.thanks(celebrant)} className={styles.thanks ?? ""} />
      <p className={styles.line}>
        {guests > 0 ? words.settled(guests, transactions) : words.settledEmpty}
      </p>
    </div>
  );
}
