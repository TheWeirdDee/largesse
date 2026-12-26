import { copy } from "@/content/copy";
import styles from "./join-slip.module.css";
import { Qr } from "./qr";

/** The way into a party, for the hall screen: a code to scan and the same code to type. */
export function JoinSlip({ code, url }: { code: string; url: string }) {
  return (
    <div className={styles.slip}>
      <div className={styles.words}>
        <p>{copy.hall.scan}</p>
        <p className={styles.small}>{copy.hall.enter}</p>
        <p className={styles.code}>{code}</p>
      </div>
      <Qr value={url} label={copy.console.qrLabel(code)} className={styles.qr ?? ""} />
    </div>
  );
}
