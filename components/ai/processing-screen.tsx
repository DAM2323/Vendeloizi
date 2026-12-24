"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { AiStep } from "@/lib/shared/constants";
import { ERROR_MESSAGES } from "@/lib/shared/result";
import type { AiJobView, AiProgress } from "@/lib/shared/types";
import { CheckIcon } from "@/components/ui/icons";
import { PageHeader } from "@/components/ui/page-header";
import { findImage, ProductImg } from "@/components/ui/product-image";
import { useAiProgress, type AdvanceJob, type RetryJob } from "./use-ai-progress";

const STEP_LABELS: Record<AiStep, string> = {
  cutout: "Clean background",
  suggest: "Name, category and color",
  on_model: "Preview on a model",
};
const SLOW_MS = 20_000;

function describe(job: AiJobView): string {
  if (job.status === "queued") return "Waiting its turn";
  if (job.status === "running" || job.status === "waiting") return "Working on it";
  if (job.status === "succeeded") return job.isMock ? "Done. Mock result, not real AI" : "Done";
  if (job.errorCode === "AI_NOT_CONFIGURED") return "Skipped";
  return ERROR_MESSAGES[job.errorCode ?? "AI_PROVIDER_FAILED"];
}

export function ProcessingScreen({
  initial,
  retry,
  advance,
  initialSlow = false,
}: {
  initial: AiProgress;
  retry: RetryJob;
  advance?: AdvanceJob;
  initialSlow?: boolean;
}) {
  const { progress, retryJob, retrying, retryError, active } = useAiProgress(initial, { retry, advance });
  const [slow, setSlow] = useState(initialSlow);
  const photo = findImage(progress.images, "original");
  const failed = progress.jobs.some((job) => job.status === "failed" && job.errorCode !== "AI_NOT_CONFIGURED");

  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, [active]);

  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col">
      <PageHeader title={active ? "Getting it ready" : failed ? "Ready with your photo" : "Ready to check"} backHref="/app" />
      <main className="flex flex-1 flex-col gap-5 px-4 pb-6">
        {photo ? (
          <figure className="relative">
            <ProductImg image={photo} name="your garment" eager className="h-[30dvh] w-full bg-ground object-contain" />
            <figcaption className="sign cut cut-ink absolute bottom-3 left-0 rotate-1 px-3 pt-1.5 pb-2 text-xl">
              Your photo
            </figcaption>
          </figure>
        ) : null}
        <div role="status">
          {retryError ? <p className="font-bold text-danger">{retryError}</p> : null}
          {active && slow ? (
            <p className="border-l-4 border-ink pl-3">
              This is taking longer than usual. You can continue now: the AI keeps going while the garment is open.
            </p>
          ) : null}
        </div>
        <ul aria-live="polite" className="border-b-2 border-ink">
          {progress.jobs.map((job) => {
            const running = job.status === "running" || job.status === "waiting";
            const broken = job.status === "failed" && job.errorCode !== "AI_NOT_CONFIGURED";
            return (
              <li key={job.step} className="border-t-2 border-ink py-3">
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-bold">{STEP_LABELS[job.step]}</p>
                    <p className={broken ? "text-danger" : "text-soft"}>{describe(job)}</p>
                  </div>
                  {job.status === "succeeded" ? <CheckIcon className="shrink-0 text-tarp" /> : null}
                  {job.canRetry ? (
                    <button
                      type="button"
                      className="btn-text shrink-0"
                      aria-disabled={retrying !== null}
                      onClick={() => retryJob(job)}
                    >
                      {retrying === job.id ? "Retrying..." : "Retry"}
                      <span className="sr-only">: {STEP_LABELS[job.step]}</span>
                    </button>
                  ) : null}
                </div>
                {running ? <div aria-hidden="true" className="working mt-2 h-1.5" /> : null}
              </li>
            );
          })}
        </ul>
      </main>
      <div className="sticky bottom-0 border-t-[3px] border-ink bg-paper px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <Link href={`/app/products/${progress.productId}/review`} className="btn min-h-[4.75rem] w-full">
          {active ? "Continue without waiting" : "Check and publish"}
        </Link>
      </div>
    </div>
  );
}
