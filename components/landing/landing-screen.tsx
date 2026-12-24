"use client";

import Link from "next/link";
import { useT } from "@/components/ui/i18n";
import { Prefs } from "@/components/ui/prefs";
import { TryDemo, type EnterDemo } from "./try-demo";

const STEP_CARDS = ["", "cut-pink", "cut-green"];

/** enterDemo is null when this deployment has no demo store. */
export function LandingScreen({ enterDemo }: { enterDemo: EnterDemo | null }) {
  const t = useT();
  const [snap, list, sell] = t.landing.slogan;
  return (
    <>
      <div className="on-blue">
        <div className="mx-auto max-w-6xl px-4 md:px-8">
          <header className="flex min-h-14 items-center justify-between py-1">
            <span className="sign text-[1.4375rem]">Vendeloizi</span>
            <div className="flex items-center">
              <Prefs />
              <Link href="/login" className="btn-text pl-2">
                {t.titles.login}
              </Link>
            </div>
          </header>
          <main className="grid gap-x-16 pt-2 pb-5 md:grid-cols-[1.15fr_1fr] md:items-center md:pt-10 md:pb-20">
            <div>
              <h1 className="sign flex flex-col items-start text-[4.1rem] leading-none md:text-[6.5rem]">
                <span className="cut px-[0.26em] pt-[0.13em] pb-[0.19em]">{snap} </span>
                <span className="cut cut-pink -mt-1 ml-[0.5em] -rotate-[1.6deg] px-[0.26em] pt-[0.13em] pb-[0.19em]">
                  {list}{" "}
                </span>
                <span className="cut cut-green -mt-1 ml-[0.1em] rotate-1 px-[0.26em] pt-[0.13em] pb-[0.19em]">
                  {sell}
                </span>
              </h1>
              <p className="mt-5 max-w-[40ch] text-lg md:text-2xl">
                {t.meta.description}
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-x-6 max-md:hidden">
                <Link href="/signup" className="btn btn-paper px-10">
                  {t.landing.start}
                </Link>
                {enterDemo ? <TryDemo enterDemo={enterDemo} /> : null}
              </div>
            </div>
            <figure className="mt-4 md:mt-0">
              <div className="grid grid-cols-2 gap-2 md:gap-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/illustrations/tee-photo.svg"
                  alt={t.landing.photoAlt}
                  width={800}
                  height={960}
                  className="aspect-[8/7] w-full object-cover md:aspect-[5/6]"
                />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/illustrations/tee-on-model.svg"
                  alt={t.landing.modelAlt}
                  width={800}
                  height={960}
                  className="aspect-[8/7] w-full object-cover object-[50%_35%] md:aspect-[5/6]"
                />
              </div>
              <figcaption className="mt-2">
                <strong>{t.landing.illustration}</strong> {t.landing.illustrationText}
              </figcaption>
            </figure>
            <div className="mt-5 flex flex-wrap items-center gap-x-3 md:hidden">
              <Link href="/signup" className="btn btn-paper flex-1 whitespace-nowrap">
                {t.landing.start}
              </Link>
              {enterDemo ? <TryDemo enterDemo={enterDemo} /> : null}
            </div>
          </main>
        </div>
      </div>

      <section className="mx-auto max-w-6xl px-4 py-12 md:px-8 md:py-20">
        <h2 className="sign text-4xl md:text-5xl">{t.landing.stepsTitle}</h2>
        <ol className="mt-8 grid gap-8 md:grid-cols-3 md:gap-10">
          {t.landing.steps.map((step, index) => (
            <li key={step.title}>
              <h3 className={`sign cut inline-block px-4 pt-2 pb-3 text-3xl ${STEP_CARDS[index]}`}>{step.title}</h3>
              <p className="mt-3 max-w-[42ch] text-lg">{step.text}</p>
            </li>
          ))}
        </ol>
        <p className="mt-10 max-w-[60ch] border-l-4 border-ink pl-4 text-lg">
          {t.landing.aiNote}
        </p>
        <Link href="/signup" className="btn mt-10 w-full md:w-auto md:px-10">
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
