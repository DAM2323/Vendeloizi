"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { errorText, type Dict } from "@/lib/shared/i18n";
import type { AiJobView, AiProgress } from "@/lib/shared/types";
import { useT } from "@/components/ui/i18n";
import { CheckIcon } from "@/components/ui/icons";
import { PageHeader } from "@/components/ui/page-header";
import { findImage, ProductImg } from "@/components/ui/product-image";
import { isActive, useAiProgress, type AdvanceJob, type RetryJob } from "./use-ai-progress";

const SLOW_MS = 20_000;

function describe(t: Dict, job: AiJobView): string {
  if (job.status === "queued") return t.ai.queued;
  if (job.status === "running" || job.status === "waiting") return t.ai.running;
  if (job.status === "succeeded") return job.isMock ? t.ai.doneMock : t.ai.done;
  if (job.errorCode === "AI_NOT_CONFIGURED") return t.ai.skipped;
  return t.errors[job.errorCode ?? "AI_PROVIDER_FAILED"];
}

export function ProcessingScreen({
  initial,
  suggestions,
  retry,
  advance,
  initialSlow = false,
}: {
  initial: AiProgress;
  suggestions: boolean;
  retry: RetryJob;
  advance?: AdvanceJob;
  initialSlow?: boolean;
}) {
  const t = useT();
  const { progress, retryJob, retrying, retryError } = useAiProgress(initial, { retry, advance });
  const [slow, setSlow] = useState(initialSlow);
  const photo = findImage(progress.images, "original");
  // Switched off, the step still runs its course on the server, but the seller never hears of it.
  const jobs = suggestions ? progress.jobs : progress.jobs.filter((job) => job.step !== "suggest");
  const active = jobs.some(isActive);
  const failed = jobs.some((job) => job.status === "failed" && job.errorCode !== "AI_NOT_CONFIGURED");

  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, [active]);

  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col">
      <PageHeader title={active ? t.titles.processing : failed ? t.ai.titleFailed : t.ai.titleDone} backHref="/app/garments" />
      <main className="flex flex-1 flex-col gap-5 px-4 pb-6">
        {photo ? (
          <figure className="relative">
            <ProductImg image={photo} name={t.common.yourGarment} eager className="h-[30dvh] w-full object-contain" />
            <figcaption className="sign cut cut-ink absolute bottom-3 left-0 rotate-1 px-3 pt-1.5 pb-2 text-xl">
              {t.ai.yourPhoto}
            </figcaption>
          </figure>
        ) : null}
        <div role="status">
          {retryError ? <p className="font-bold text-danger">{errorText(t, retryError)}</p> : null}
          {active && slow ? (
            <p className="border-l-4 border-ink pl-3">{t.ai.slow}</p>
          ) : null}
        </div>
        <ul aria-live="polite" className="border-b-2 border-ink">
          {jobs.map((job) => {
            const running = job.status === "running" || job.status === "waiting";
            const broken = job.status === "failed" && job.errorCode !== "AI_NOT_CONFIGURED";
            return (
              <li key={job.step} className="border-t-2 border-ink py-3">
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-bold">{t.ai.steps[job.step]}</p>
                    <p className={broken ? "text-danger" : "text-soft"}>{describe(t, job)}</p>
                  </div>
                  {job.status === "succeeded" ? <CheckIcon className="shrink-0 text-tarp" /> : null}
                  {job.canRetry ? (
                    <button
                      type="button"
                      className="btn-text shrink-0"
                      aria-disabled={retrying !== null}
                      onClick={() => retryJob(job)}
                    >
                      {retrying === job.id ? t.common.retrying : t.common.retry}
                      <span className="sr-only">: {t.ai.steps[job.step]}</span>
                    </button>
                  ) : null}
                </div>
                {running ? <div aria-hidden="true" className="working mt-2 h-1.5" /> : null}
              </li>
            );
          })}
        </ul>
      </main>
      <footer className="sticky bottom-0 border-t-[3px] border-ink bg-paper px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <Link href={`/app/products/${progress.productId}/review`} className="btn min-h-[4.75rem] w-full">
          {active ? t.ai.continue : t.ai.check}
        </Link>
      </footer>
    </div>
  );
}
