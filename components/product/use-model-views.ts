"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ModelId } from "@/lib/shared/constants";
import type { AppError, Result } from "@/lib/shared/result";
import type { RequestModelViewInput } from "@/lib/shared/schemas";
import type { ModelViews } from "@/lib/shared/types";
import {
  advanceOverHttp,
  isActive,
  NETWORK_WAIT_MS,
  wait,
  type AdvanceJob,
  type RetryJob,
} from "@/components/ai/use-ai-progress";
import { needsLogin, run } from "@/components/ui/client";

export type ModelView = ModelViews["views"][number];
export type RequestModelView = (input: RequestModelViewInput) => Promise<Result<{ jobId: string }>>;

const SETTLE_MS = 5000;
export const isMaking = (view: ModelView) => view.status !== "none" && isActive({ status: view.status });

/**
 * Asks for one preview at a time and drives it until it ends. What the page loaded is the truth: each step only
 * asks for a fresh copy, so leaving and coming back continues from the saved state.
 */
export function useModelViews({
  productId,
  loaded,
  request,
  retry,
  advance = advanceOverHttp,
  refresh,
  onLoggedOut,
}: {
  productId: string;
  /** null: the previews could not be loaded. The rest of the page works without them. */
  loaded: ModelViews | null;
  request: RequestModelView;
  retry: RetryJob;
  advance?: AdvanceJob;
  refresh: () => void;
  onLoggedOut: () => void;
}) {
  // Accepted by the server, and not yet in the loaded copy.
  const [accepted, setAccepted] = useState<{ modelId: ModelId; jobId: string; over: ModelViews | null } | null>(null);
  const [asking, setAsking] = useState<ModelId | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const [last, setLast] = useState<ModelId | null>(null);
  const lock = useRef(false);
  const calls = useRef({ advance, refresh });
  useEffect(() => {
    calls.current = { advance, refresh };
  });

  // The main preview has its own place on the page, with its own progress and its own retry. It only comes here,
  // as a model that was never tried, when it failed for good and the server lets the seller ask again.
  const views = (loaded?.views ?? [])
    .flatMap((view): ModelView[] => {
      if (!view.isMain) return [view];
      return view.canRequest && !view.canRetry ? [{ ...view, status: "none", jobId: null, errorCode: null }] : [];
    })
    .map((view): ModelView =>
      accepted && accepted.over === loaded && accepted.modelId === view.modelId
        ? { ...view, status: "queued", jobId: accepted.jobId, errorCode: null, canRetry: false, canRequest: false }
        : view,
    );
  const making = views.filter(isMaking);
  const jobIds = making.flatMap((view) => (view.jobId ? [view.jobId] : [])).join(" ");

  const drive = useCallback(async (jobId: string, signal: AbortSignal) => {
    while (!signal.aborted) {
      let pause = NETWORK_WAIT_MS;
      try {
        const result = await calls.current.advance(jobId, signal);
        if (signal.aborted) return;
        if (result.ok && result.data.retryAfterMs !== null) {
          pause = result.data.retryAfterMs;
        } else if (result.ok || result.error.code === "NOT_FOUND" || result.error.code === "UNAUTHENTICATED") {
          // Finished. The fresh copy ends this loop; if it does not arrive, ask again.
          calls.current.refresh();
          pause = SETTLE_MS;
        }
      } catch {
        // No connection. Keep trying: the job itself is safe on the server.
      }
      await wait(pause, signal);
    }
  }, []);

  useEffect(() => {
    if (!jobIds) return;
    const controller = new AbortController();
    for (const jobId of jobIds.split(" ")) void drive(jobId, controller.signal);
    return () => controller.abort();
  }, [jobIds, drive]);

  async function make(view: ModelView) {
    if (lock.current || making.length > 0) return;
    lock.current = true; // a second tap can arrive before the screen changes
    setAsking(view.modelId);
    setLast(view.modelId);
    setError(null);
    const { jobId, modelId } = view;
    const again = !view.canRequest && jobId;
    const result = await run(() => (again ? retry(jobId) : request({ productId, modelId })));
    lock.current = false;
    setAsking(null);
    if (result.ok) {
      setAccepted({ modelId, jobId: result.data.jobId, over: loaded });
    } else {
      if (needsLogin(result.error)) return onLoggedOut();
      setError(result.error);
    }
    refresh();
  }

  return { views, making, asking, error, last, make };
}
