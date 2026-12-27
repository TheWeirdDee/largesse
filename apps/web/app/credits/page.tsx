import type { Metadata } from "next";
import Image from "next/image";
import { PageShell } from "@/components/page-shell";
import { copy } from "@/content/copy";
import { recordings } from "@/lib/music";
import { LICENCE, photos } from "@/lib/photos";

export const metadata: Metadata = { title: copy.credits.pageTitle };

export default function CreditsPage() {
  const { credits, site } = copy;
  return (
    <PageShell>
      <div className="shell grid gap-x-16 gap-y-10 py-12 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:py-20">
        <div>
          <h1 className="display text-[clamp(3.2rem,11vw,6rem)]">{credits.title}</h1>
          <p className="mt-6 max-w-md text-lg">{credits.intro}</p>
          <a
            href={LICENCE.url}
            target="_blank"
            rel="noreferrer"
            className="link mt-4 inline-flex min-h-11 items-center font-[640]"
          >
            {LICENCE.name}
            <span className="sr-only">{site.opensNew}</span>
          </a>
          <h2 className="mt-10 text-xl font-[660]">{credits.music}</h2>
          <p className="mt-2 max-w-md">{credits.musicIntro}</p>
          <ul className="mt-4 grid max-w-md gap-3">
            {recordings.map(({ title, author, source }) => (
              <li key={source} className="border-t border-ink/35 pt-3">
                <p className="font-[660] [overflow-wrap:anywhere]">{title}</p>
                <p>{credits.by(author)}</p>
                <a
                  href={source}
                  target="_blank"
                  rel="noreferrer"
                  className="link inline-flex min-h-11 items-center"
                >
                  {credits.source}
                  <span className="sr-only">{site.opensNew}</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
        <ul className="border-b border-ink/35">
          {Object.values(photos).map((photo) => (
            <li
              key={photo.src}
              className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-4 border-t border-ink/35 py-3 sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-6"
            >
              <Image
                src={photo.src}
                width={photo.width}
                height={photo.height}
                sizes="8rem"
                alt={photo.alt}
                className="aspect-[4/3] w-full object-cover object-top"
              />
              <div className="min-w-0">
                <p className="font-[660] [overflow-wrap:anywhere]">
                  {photo.title.replace(/\.jpg$/, "")}
                </p>
                <p>{credits.by(photo.author)}</p>
                <a
                  href={photo.source}
                  target="_blank"
                  rel="noreferrer"
                  className="link inline-flex min-h-11 items-center"
                >
                  {credits.source}
                  <span className="sr-only">{site.opensNew}</span>
                </a>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </PageShell>
  );
}
