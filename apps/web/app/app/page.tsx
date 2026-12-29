import { ArrowRight, Crown, PartyPopper, Play, Undo2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { JoinForm } from "@/components/join-form";
import { copy } from "@/content/copy";

const words = copy.home;
const ways = [
  { href: "/app/demo", icon: Play, ...words.ways.demo },
  { href: "/app/host", icon: PartyPopper, ...words.ways.host },
  { href: "/app/recover", icon: Undo2, ...words.ways.recover },
  { href: "/app/receive", icon: Crown, ...words.ways.receive },
];

export const metadata: Metadata = { title: words.title };

export default function AppHome() {
  return (
    <AppShell>
      <div className="grid lg:min-h-[calc(100svh-4rem)] lg:grid-cols-2">
        <section className="ground-olive px-[clamp(1rem,3.4vw,3rem)] pt-9 pb-11 lg:flex lg:flex-col lg:justify-center lg:py-20">
          <h1 className="display text-[clamp(3.2rem,min(15vw,16svh),8rem)]">{words.title}</h1>
          <p className="mt-6 max-w-md text-xl">{words.intro}</p>
          <JoinForm className="mt-8" />
        </section>
        <section className="px-[clamp(1rem,3.4vw,3rem)] pt-9 pb-10 lg:flex lg:flex-col lg:justify-center lg:py-20">
          <h2 className="headline text-2xl lg:text-3xl">{words.more}</h2>
          <ul className="mt-5 border-b border-ink/30">
            {ways.map(({ href, icon: Icon, title, text }) => (
              <li key={href} className="border-t border-ink/30">
                <Link href={href} prefetch className="group flex items-center gap-4 py-4 lg:py-6">
                  <Icon aria-hidden="true" className="size-6 shrink-0 text-brick" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-xl font-[720] underline-offset-4 group-hover:underline">
                      {title}
                    </span>
                    <span className="mt-0.5 block">{text}</span>
                  </span>
                  <ArrowRight
                    aria-hidden="true"
                    className="size-5 shrink-0 transition-transform group-hover:translate-x-1"
                  />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </AppShell>
  );
}
