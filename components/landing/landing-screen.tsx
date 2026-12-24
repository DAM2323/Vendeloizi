"use client";

import Link from "next/link";
import { useT } from "@/components/ui/i18n";
import { Logo } from "@/components/ui/logo";
import { Prefs } from "@/components/ui/prefs";
import { TryDemo, type EnterDemo } from "./try-demo";

// From 1536 px on, the page grows with the screen instead of floating in the middle of it.
const WIDTH = "mx-auto max-w-6xl px-4 md:px-8 2xl:max-w-[88vw]";
const STEP_CARDS = ["", "cut-pink", "cut-green"];

/** Plain <img>: an optimizer would re-encode the result. Only the frame and the crop are ours. */
function Example({ src, alt, tag, card, crop }: Record<"src" | "alt" | "tag" | "card" | "crop", string>) {
  return (
    <figure className="relative min-w-0 pb-2">
      <div className="relative aspect-[8/7] overflow-hidden md:aspect-[3/4]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt} width={864} height={1152} fetchPriority="high" className={`absolute ${crop}`} />
      </div>
      <figcaption
        className={`sign cut absolute bottom-0 -left-1 px-3 pt-1.5 pb-2 whitespace-nowrap lg:text-xl 2xl:text-3xl ${card}`}
      >
        {tag}
      </figcaption>
    </figure>
  );
}

/** enterDemo is null when this deployment has no demo store. */
export function LandingScreen({ enterDemo, suggestions }: { enterDemo: EnterDemo | null; suggestions: boolean }) {
  const t = useT();
  const [snap, list, sell] = t.landing.slogan;
  return (
    <>
      <div className="on-blue">
        <div className={WIDTH}>
          <header className="flex min-h-14 items-center justify-between py-1 lg:py-3">
            <Logo tone="onDark" className="h-8 lg:h-12" />
            <div className="flex items-center">
              <Prefs />
              <Link href="/login" className="btn-text pl-2">
                {t.titles.login}
              </Link>
            </div>
          </header>
          <main className="grid gap-x-16 pt-2 pb-5 md:grid-cols-[1.15fr_1fr] md:items-center md:pt-10 md:pb-20 2xl:grid-cols-[1fr_1.2fr] 2xl:pt-4 2xl:pb-14">
            <div>
              <h1 className="sign flex flex-col items-start text-[4.1rem] leading-none lg:text-[6.5rem] 2xl:text-[max(6rem,min(7.6vw,14.8vh))]">
                <span className="cut px-[0.26em] pt-[0.13em] pb-[0.19em]">{snap} </span>
                <span className="cut cut-pink -mt-1 ml-[0.5em] -rotate-[1.6deg] px-[0.26em] pt-[0.13em] pb-[0.19em]">
                  {list}{" "}
                </span>
                <span className="cut cut-green -mt-1 ml-[0.1em] rotate-1 px-[0.26em] pt-[0.13em] pb-[0.19em]">
                  {sell}
                </span>
              </h1>
              <p className="mt-4 max-w-[40ch] md:mt-5 text-lg md:text-2xl 2xl:mt-8 2xl:text-[1.7vw]">
                {t.meta.description}
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-x-6 max-md:hidden">
                <Link href="/signup" className="btn btn-paper px-10 2xl:min-h-20 2xl:px-14 2xl:text-3xl">
                  {t.landing.start}
                </Link>
                {enterDemo ? <TryDemo enterDemo={enterDemo} /> : null}
              </div>
            </div>
            <figure className="mt-4 md:mt-0">
              <div className="grid grid-cols-2 gap-2 md:gap-4 2xl:gap-6">
                <Example
                  src="/examples/shirt-photo.jpg"
                  alt={t.landing.photoAlt}
                  tag={t.landing.photoTag}
                  card="cut-ink rotate-1"
                  crop="inset-0 size-full object-cover"
                />
                {/* The model stands small in a full-length picture: zoom in, from the head to the hands. */}
                <Example
                  src="/examples/shirt-on-model.jpg"
                  alt={t.landing.modelAlt}
                  tag={t.images.onModel}
                  card="cut-pink -rotate-2"
                  crop="top-[-12.5%] left-[-25%] w-[150%] max-w-none md:top-[-9.6%] md:left-[-42.5%] md:w-[185%]"
                />
              </div>
              <figcaption className="mt-2 text-sm md:mt-3 md:text-base leading-snug text-pretty 2xl:text-xl">{t.landing.caption}</figcaption>
            </figure>
            <div className="mt-4 flex flex-wrap items-center gap-x-3 md:hidden">
              <Link href="/signup" className="btn btn-paper flex-1 whitespace-nowrap">
                {t.landing.start}
              </Link>
              {enterDemo ? <TryDemo enterDemo={enterDemo} /> : null}
            </div>
          </main>
        </div>
      </div>

      <section aria-labelledby="steps-title" className={`${WIDTH} py-12 md:py-20 2xl:py-28`}>
        <h2 id="steps-title" className="sign text-4xl md:text-5xl 2xl:text-7xl">{t.landing.stepsTitle}</h2>
        <ol className="mt-8 grid gap-8 md:grid-cols-3 md:gap-10 2xl:mt-12 2xl:gap-16">
          {t.landing.steps.map((step, index) => (
            <li key={step.title}>
              <h3 className={`sign cut inline-block px-4 pt-2 pb-3 text-3xl 2xl:text-5xl ${STEP_CARDS[index]}`}>{step.title}</h3>
              <p className="mt-3 max-w-[42ch] text-lg 2xl:mt-5 2xl:text-2xl">
                {step.text}
                {index === 0 && suggestions ? ` ${t.landing.suggestNote}` : null}
              </p>
            </li>
          ))}
        </ol>
        <p className="mt-10 max-w-[60ch] border-l-4 border-ink pl-4 text-lg 2xl:mt-14 2xl:text-2xl">
          {t.landing.aiNote}
        </p>
        <Link href="/signup" className="btn mt-10 w-full md:w-auto md:px-10 2xl:min-h-20 2xl:px-14 2xl:text-3xl">
          {t.landing.open}
        </Link>
        <footer className="mt-10">
          <Link href="/privacy" className="btn-text">
            {t.titles.privacy}
          </Link>
        </footer>
      </section>
    </>
  );
}
