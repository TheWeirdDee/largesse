import { business } from "@/content/landing";

/** How this could become a business. All of it is a proposal, and it says so first. */
export function Business() {
  return (
    <section id="business" className="ground-olive scroll-mt-4">
      <div className="shell grid gap-x-16 gap-y-12 py-16 lg:grid-cols-12 lg:py-28">
        <div className="lg:col-span-7">
          <h2 className="display text-[clamp(2.9rem,11vw,6.6rem)]">{business.title}</h2>
          <p className="mt-6 max-w-xl text-lg lg:text-xl">{business.text}</p>
          <dl className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2">
            {business.ways.map(({ title, text }) => (
              <div key={title} className="border-t-2 border-paper/45 pt-4">
                <dt className="headline text-[1.75rem]">{title}</dt>
                <dd className="mt-2.5 text-lg text-paper/90">{text}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="ground-paper typed self-end px-6 py-8 shadow-sheet sm:px-9 lg:col-span-5 lg:rotate-1">
          <h3 className="text-xl font-bold">{business.needsTitle}</h3>
          <ol className="mt-5 list-decimal space-y-3 pl-6 text-[1.0625rem] leading-snug">
            {business.needs.map((need) => (
              <li key={need}>{need}</li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
