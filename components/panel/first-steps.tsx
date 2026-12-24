"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import type { Dashboard, Store } from "@/lib/shared/types";
import { useT } from "@/components/ui/i18n";
import { CameraIcon, CheckIcon } from "@/components/ui/icons";
import type { useShare } from "./use-share";

/** The way to a working store. The step to do now is the bright one. */
export function FirstSteps({
  dashboard,
  store,
  sharing,
}: {
  dashboard: Dashboard;
  store: Store;
  sharing: ReturnType<typeof useShare>;
}) {
  const t = useT();
  const { hasGarment, hasPublished } = dashboard.steps;
  const draft = dashboard.recentProducts.find((product) => product.status === "draft");
  const steps: { title: string; text: string; done: boolean; action: ReactNode }[] = [
    {
      title: t.steps.one,
      text: t.steps.oneText,
      done: hasGarment,
      action: (
        <Link href="/app/new" className="btn w-full px-2 max-lg:text-xl">
          <CameraIcon />
          {t.steps.oneAction}
        </Link>
      ),
    },
    {
      title: t.steps.two,
      text: t.steps.twoText,
      done: hasPublished,
      action: (
        <Link href={draft ? `/app/products/${draft.id}/review` : "/app/garments"} className="btn w-full">
          {t.steps.twoAction}
        </Link>
      ),
    },
    {
      title: t.steps.three,
      text: t.steps.threeText,
      done: false,
      action: (
        <>
          <button type="button" className="btn w-full" onClick={sharing.share}>
            {t.steps.threeAction}
          </button>
          <Link href={`/s/${store.slug}`} className="btn-text">
            {t.nav.asCustomer}
          </Link>
        </>
      ),
    },
  ];
  const now = steps.findIndex((step) => !step.done);
  return (
    <section aria-labelledby="steps-title">
      <h2 id="steps-title" className="sign mb-3 text-[1.6875rem]">
        {t.steps.title}
      </h2>
      <ol className="grid gap-3 lg:grid-cols-3 lg:gap-5">
        {steps.map((step, index) => (
          <li
            key={step.title}
            aria-current={index === now ? "step" : undefined}
            className={`flex flex-col px-5 py-5 lg:px-6 lg:py-7 ${
              index === now ? "cut" : step.done ? "border-2 border-ink" : "border-2 border-dashed border-soft"
            }`}
          >
            <p className="flex min-h-7 items-center justify-between font-bold">
              {t.steps.step(index + 1)}
              {step.done ? (
                <span className="flex items-center gap-1.5 bg-green px-2 py-0.5 text-coal">
                  <CheckIcon width={18} height={18} />
                  {t.steps.done}
                </span>
              ) : null}
            </p>
            <h3 className="sign mt-1 text-2xl lg:text-3xl">{step.title}</h3>
            <p className="mt-2 mb-5">{step.text}</p>
            {index === now ? <div className="mt-auto flex flex-col items-start gap-1">{step.action}</div> : null}
          </li>
        ))}
      </ol>
      <p role="status" className="mt-2 font-bold [overflow-wrap:anywhere] empty:hidden">
        {sharing.note}
      </p>
    </section>
  );
}
