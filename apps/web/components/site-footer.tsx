import Link from "next/link";
import { copy } from "@/content/copy";
import { Wordmark, WovenTrim } from "./brand";

export function SiteFooter() {
  const link = "inline-block py-2.5 text-mist hover:text-ivory";
  return (
    <footer className="no-print bg-night text-ivory">
      <div className="shell flex flex-col gap-6 py-10 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Wordmark />
          <p className="mt-1 text-mist">{copy.site.footer}</p>
        </div>
        <ul className="flex flex-wrap gap-x-7">
          <li>
            <Link href="/how" className={link}>
              {copy.site.nav.how}
            </Link>
          </li>
          <li>
            <Link href="/evidence" className={link}>
              {copy.site.nav.evidence}
            </Link>
          </li>
          <li>
            <Link href="/host" className={link}>
              {copy.site.nav.host}
            </Link>
          </li>
          <li>
            <a href="https://github.com/TheWeirdDee/largesse" className={link}>
              {copy.site.source}
            </a>
          </li>
        </ul>
      </div>
      <WovenTrim />
    </footer>
  );
}
