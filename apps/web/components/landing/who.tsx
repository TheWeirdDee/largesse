import Image from "next/image";
import Link from "next/link";
import { copy } from "@/content/copy";
import { type Photo, photos } from "@/lib/photos";

const { who } = copy.landing;

/** The four people at every party, and what each of them gets. */
export function Who() {
  return (
    <section className="ground-olive">
      <div className="shell grid gap-x-14 gap-y-9 py-12 lg:grid-cols-12 lg:py-20">
        <div className="lg:col-span-5">
          <h2 className="display text-[clamp(2.9rem,11.6vw,5.6rem)]">{who.title}</h2>
          <div className="mt-7 grid grid-cols-[3fr_2fr] gap-3 lg:mt-9">
            <Picture photo={photos.sofa} focus="object-[70%_40%]" />
            <Picture photo={photos.mc} focus="object-[30%_30%]" />
          </div>
        </div>
        <div className="lg:col-span-7 lg:self-end">
          <dl>
            {who.people.map((one) => (
              <div
                key={one.who}
                className="grid gap-x-8 gap-y-1.5 border-t-2 border-paper/45 py-4 sm:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:py-5"
              >
                <dt className="headline text-[1.75rem] lg:text-[2.1rem]">{one.who}</dt>
                <dd className="text-lg">
                  {one.text}
                  {"href" in one ? (
                    <Link
                      href={one.href}
                      className="link flex min-h-11 w-fit items-center font-[660]"
                    >
                      {one.action}
                    </Link>
                  ) : null}
                </dd>
              </div>
            ))}
          </dl>
          <p className="border-t-2 border-paper/45 pt-4 text-sage-light">
            {who.stage}{" "}
            <Link
              href="/under-the-hood#business"
              className="link inline-flex min-h-11 items-center font-[640]"
            >
              {who.business}
            </Link>
          </p>
        </div>
      </div>
    </section>
  );
}

function Picture({ photo, focus }: { photo: Photo; focus: string }) {
  return (
    <div className="relative h-[13rem] sm:h-[18rem] lg:h-[clamp(16rem,24vw,24rem)]">
      <Image
        src={photo.src}
        alt={photo.alt}
        fill
        sizes="(min-width: 1024px) 24vw, 58vw"
        className={`object-cover ${focus}`}
      />
      <p className="absolute right-0 bottom-0 bg-olive-dark px-2 py-0.5 text-xs text-paper sm:text-sm">
        {copy.landing.photo(photo.author)}
      </p>
    </div>
  );
}
