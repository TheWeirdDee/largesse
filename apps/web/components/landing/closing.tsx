import { copy } from "@/content/copy";
import { ButtonLink } from "../button";
import { Note } from "../note";
import styles from "./closing.module.css";

const { close } = copy.landing;

/** The last poster: brick ground, a hand of notes, two ways to begin. */
export function Closing() {
  return (
    <section className={`${styles.closing} ground-brick`}>
      <div className={`shell ${styles.inner}`}>
        <h2 className="poster text-[clamp(3.6rem,13vw,10rem)] uppercase">{close.title}</h2>
        <div className="mt-9 flex flex-wrap gap-3 lg:mt-12">
          <ButtonLink href="/app/demo" tone="cream">
            {close.demo}
          </ButtonLink>
          <ButtonLink href="/app/host" tone="line">
            {close.host}
          </ButtonLink>
        </div>
      </div>
      <div aria-hidden="true" className={styles.notes}>
        <Note denomination={20} large className={styles.a ?? ""} />
        <Note denomination={100} large className={styles.b ?? ""} />
        <Note denomination={5} large className={styles.c ?? ""} />
        <Note denomination={1} large className={styles.d ?? ""} />
      </div>
    </section>
  );
}
