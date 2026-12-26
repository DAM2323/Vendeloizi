"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useT } from "@/components/ui/i18n";
import { Logo } from "@/components/ui/logo";

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="sign text-2xl">{title}</h2>
      {children}
    </section>
  );
}

export function PrivacyScreen() {
  const t = useT();
  const p = t.privacy;
  return (
    <>
      <header className="on-blue px-4 pt-1 pb-8 md:px-8">
        <div className="mx-auto max-w-2xl">
          <Link href="/" className="inline-flex min-h-12 items-center">
            <Logo tone="onDark" className="h-9 lg:h-12" />
          </Link>
          <h1 className="mt-3">
            <span className="sign cut inline-block -rotate-1 px-5 pt-3 pb-4 text-4xl">{t.titles.privacy}</span>
          </h1>
        </div>
      </header>
      <main className="mx-auto flex max-w-2xl flex-col gap-9 px-4 py-9 text-lg">
        <Part title={p.stored.title}>
          <p>{p.stored.account}</p>
          <p>{p.stored.sales}</p>
          <p>{p.stored.metadata}</p>
          <p>{p.stored.cookies}</p>
        </Part>
        <Part title={p.public.title}>
          <p>{p.public.text}</p>
        </Part>
        <Part title={p.people.title}>
          <p>{p.people.text}</p>
        </Part>
        <Part title={p.onModel.title}>
          <p>
            {p.onModel.text} {p.onModel.linkBefore}{" "}
            <a href="https://clothsyai.fabricvton.com/tos" className="font-bold underline underline-offset-4">
              {p.onModel.link}
            </a>
            .
          </p>
          <p>{p.onModel.skip}</p>
          <p>{p.onModel.models}</p>
        </Part>
        <Part title={p.payments.title}>
          <p>{p.payments.text}</p>
          <p>{p.payments.provider}</p>
          <p>{p.payments.device}</p>
        </Part>
        <Part title={p.suggestions.title}>
          <p>{p.suggestions.text}</p>
        </Part>
        <Part title={p.deletion.title}>
          <p>{p.deletion.text}</p>
        </Part>
      </main>
    </>
  );
}
