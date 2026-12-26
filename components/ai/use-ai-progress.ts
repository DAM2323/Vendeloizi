"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AppError, Result } from "@/lib/shared/result";
import type { AiAdvance, AiJobView, AiProgress, ProductImage } from "@/lib/shared/types";
import { run } from "@/components/ui/client";

export type AdvanceJob = (jobId: string, signal: AbortSignal) => Promise<Result<AiAdvance>>;
export type RetryJob = (jobId: string) => Promise<Result<{ jobId: string }>>;

export const NETWORK_WAIT_MS = 3000;
export const isActive = (job: Pick<AiJobView, "status">) => job.status !== "succeeded" && job.status !== "failed";

export const advanceOverHttp: AdvanceJob = async (jobId, signal) => {
  const response = await fetch(`/api/ai/jobs/${jobId}/advance`, { method: "POST", signal });
  return (await response.json()) as Result<AiAdvance>;
};

function mergeImages(previous: ProductImage[], incoming: ProductImage[]): ProductImage[] {
  // One image per kind, except the extra previews: one per model.
  const slot = (image: ProductImage) => (image.kind === "model_view" ? `model_view ${image.modelId}` : image.kind);
  const bySlot = new Map(previous.map((image) => [slot(image), image]));
  for (const image of incoming) bySlot.set(slot(image), image);
  return [...bySlot.values()];
}

/** Several loops answer in any order: a finished job never goes back to unfinished. */
function mergeJobs(previous: AiJobView[], incoming: AiJobView[]): AiJobView[] {
  const known = new Map(previous.map((job) => [job.id, job]));
  return incoming.map((job) => {
    const before = known.get(job.id);
    return before && !isActive(before) && isActive(job) ? before : job;
  });
}

export const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => (clearTimeout(timer), resolve()), { once: true });
  });

/**
 * Drives the unfinished AI jobs: one loop per job that asks the server to advance it until it ends.
 * It stops when the screen closes; opening any screen that uses it resumes from the saved state.
 */
export function useAiProgress(
  initial: AiProgress,
  { advance = advanceOverHttp, retry }: { advance?: AdvanceJob; retry: RetryJob },
) {
  const [progress, setProgress] = useState(initial);
  const [retrying, setRetrying] = useState<string | null>(null);
  const [retryError, setRetryError] = useState<AppError | null>(null);
  const loops = useRef(new Map<string, AbortController>());
  const epoch = useRef(0); // grows with each retry; older answers may still describe the old attempt
  const advanceRef = useRef(advance);
  useEffect(() => {
    advanceRef.current = advance;
  });

  const drive = useCallback(async (jobId: string, signal: AbortSignal) => {
    while (!signal.aborted) {
      const startedAt = epoch.current;
      let result: Result<AiAdvance> | null = null;
      try {
        result = await advanceRef.current(jobId, signal);
      } catch {
        // No connection. Keep trying: the job itself is safe on the server.
      }
      if (signal.aborted) return;
      if (result?.ok) {
        if (startedAt !== epoch.current) continue;
        const { retryAfterMs, ...next } = result.data;
        setProgress((previous) => ({
          productId: next.productId,
          jobs: mergeJobs(previous.jobs, next.jobs),
          suggestion: next.suggestion ?? previous.suggestion,
          images: mergeImages(previous.images, next.images),
        }));
        if (retryAfterMs === null) return;
        await wait(retryAfterMs, signal);
      } else if (result && (result.error.code === "NOT_FOUND" || result.error.code === "UNAUTHENTICATED")) {
        return;
      } else {
        await wait(NETWORK_WAIT_MS, signal);
      }
    }
  }, []);

  useEffect(() => {
    for (const job of progress.jobs) {
      if (!isActive(job) || loops.current.has(job.id)) continue;
      const controller = new AbortController();
      loops.current.set(job.id, controller);
      void drive(job.id, controller.signal);
    }
  }, [progress.jobs, drive]);

  useEffect(() => {
    const running = loops.current;
    return () => {
      for (const controller of running.values()) controller.abort();
      running.clear();
    };
  }, []);

  async function retryJob(job: AiJobView) {
    if (retrying) return;
    setRetrying(job.id);
    setRetryError(null);
    const result = await run(() => retry(job.id));
    setRetrying(null);
    if (!result.ok) return setRetryError(result.error);
    const { jobId } = result.data;
    epoch.current += 1;
    loops.current.get(jobId)?.abort();
    loops.current.delete(jobId); // the same row can be resumed under the same id
    setProgress((previous) => ({
      ...previous,
      jobs: previous.jobs.map((item) =>
        item.step === job.step ? { ...item, id: jobId, status: "queued", errorCode: null, canRetry: false } : item,
      ),
    }));
  }

  return { progress, retryJob, retrying, retryError };
}
