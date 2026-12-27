import { ArrowRight } from "lucide-react";
import { copy } from "@/content/copy";
import { longDate } from "@/lib/dates";
import type { Party } from "@/lib/party/types";
import { HomeLink } from "../brand";
import { Button } from "../button";
import { Note } from "../note";
import { Poster } from "../poster";
import styles from "./guest.module.css";

const words = copy.guest;

/** The invitation a guest opens from a link or a QR code. */
export function Invitation({ party, onJoin }: { party: Party; onJoin: () => void }) {
  return (
    <div className={`${styles.invitation} ground-olive`}>
      <div aria-hidden="true" className={`${styles.sun} worn`} />
      <div className="flex items-center justify-between">
        <HomeLink />
        <p className="font-[650]">{words.status[party.status === "paused" ? "paused" : "open"]}</p>
      </div>
      <div className={styles.names}>
        <p className="text-xl font-[640] tracking-[-0.02em]">{words.invited(party.hostName)}</p>
        <Poster text={party.name} loose shape={1.1} className={styles.title ?? ""} />
        <p className="mt-4 text-2xl font-[640] tracking-[-0.03em]">
          {words.celebrating(party.celebrantName)}
        </p>
        {party.date ? <p className="mt-1 text-lg">{longDate(party.date)}</p> : null}
      </div>
      <div aria-hidden="true" className={styles.fan}>
        <Note denomination={20} large first />
        <Note denomination={5} large first />
        <Note denomination={100} large first />
      </div>
      <div className={styles.join}>
        <Button tone="cream" className="w-full text-xl" onClick={onJoin}>
          {words.join}
          <ArrowRight aria-hidden="true" className="size-6" />
        </Button>
        <p className="small-print mt-2.5 text-center">{words.joinHint}</p>
      </div>
    </div>
  );
}
