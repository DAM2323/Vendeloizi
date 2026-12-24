"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { Currency } from "@/lib/shared/constants";
import type { AppError, Result } from "@/lib/shared/result";
import type { SaveProductInput } from "@/lib/shared/schemas";
import type { AiProgress, Product } from "@/lib/shared/types";
import { isActive, useAiProgress, type AdvanceJob, type RetryJob } from "@/components/ai/use-ai-progress";
import { focusFirstError, needsLogin, run } from "@/components/ui/client";
import { FormError } from "@/components/ui/field";
import { useT } from "@/components/ui/i18n";
import { PageHeader } from "@/components/ui/page-header";
import { DeleteDialog } from "./delete-dialog";
import { ProductFields } from "./product-fields";
import { ProductImages } from "./product-images";
import { useProductDraft } from "./use-product-draft";

export type SaveProduct = (input: SaveProductInput, intent: "save" | "publish") => Promise<Result<Product>>;

export function ReviewScreen({
  product,
  progress: initialProgress,
  suggestions,
  currency,
  saveProduct,
  deleteProduct,
  retry,
  advance,
  initialDialog = null,
  initialPending = null,
}: {
  product: Product;
  progress: AiProgress;
  suggestions: boolean;
  currency: Currency;
  saveProduct: SaveProduct;
  deleteProduct: (productId: string) => Promise<Result<null>>;
  retry: RetryJob;
  advance?: AdvanceJob;
  initialDialog?: "delete" | null;
  initialPending?: "save" | "publish" | "delete" | null;
}) {
  const t = useT();
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [dialog, setDialog] = useState(initialDialog);
  const [pending, setPending] = useState(initialPending);
  const ai = useAiProgress(initialProgress, { retry, advance });
  const { suggestion, jobs } = ai.progress;
  const draft = useProductDraft(product, suggestion);
  const suggestJob = jobs.find((job) => job.step === "suggest");
  const hasSuggestion = Boolean(suggestion && (suggestion.name || suggestion.category || suggestion.color));

  // A draft made while suggestions were on keeps its suggestion, and says so.
  let note = suggestions ? t.review.empty : t.review.manual;
  if (hasSuggestion) note = suggestJob?.isMock ? t.review.mock : t.review.suggested;
  else if (suggestions && suggestJob && isActive(suggestJob)) note = t.review.waiting;

  function fail(error: AppError) {
    setPending(null);
    if (needsLogin(error)) return router.replace("/login");
    draft.setError(error);
    focusFirstError(form.current);
  }

  async function submit(intent: "save" | "publish") {
    if (pending) return;
    const input = draft.validate(intent === "publish");
    if (!input.ok) return fail(input.error);
    setPending(intent);
    draft.setError(null);
    const result = await run(() => saveProduct(input.data, intent));
    if (!result.ok) return fail(result.error);
    router.replace(intent === "publish" ? `/app/products/${product.id}?published=1` : "/app/garments");
  }

  async function remove() {
    if (pending) return;
    setPending("delete");
    draft.setError(null);
    const result = await run(() => deleteProduct(product.id));
    if (result.ok || result.error.code === "NOT_FOUND") return router.replace("/app/garments");
    setDialog(null);
    fail(result.error);
  }

  return (
    <form
      ref={form}
      noValidate
      className="mx-auto flex min-h-dvh max-w-5xl flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        void submit("publish");
      }}
    >
      <PageHeader title={t.titles.review} backHref="/app/garments" />
      <main className="grid flex-1 content-start gap-x-12 gap-y-5 px-4 pb-8 md:grid-cols-[1fr_1fr]">
        <ProductImages
          progress={ai.progress}
          draft={draft}
          retryJob={ai.retryJob}
          retrying={ai.retrying}
          retryError={ai.retryError}
        />
        <div className="flex flex-col gap-4">
          <p role="status" className="text-soft">
            {note}
          </p>
          <ProductFields draft={draft} currency={currency} />
          {product.status === "draft" ? (
            <button
              type="button"
              className="btn-text mt-2 self-start text-danger"
              aria-disabled={pending !== null}
              onClick={() => pending === null && setDialog("delete")}
            >
              {t.remove.draft}
            </button>
          ) : null}
        </div>
      </main>
      <footer className="sticky bottom-0 z-10 border-t-[3px] border-ink bg-paper pb-[max(1rem,env(safe-area-inset-bottom))]">
        <FormError error={draft.error} />
        <div className="mx-auto grid max-w-md grid-cols-[auto_1fr] gap-2 px-4 pt-3">
          <button type="button" className="btn btn-line px-4" aria-disabled={pending !== null} onClick={() => submit("save")}>
            {pending === "save" ? t.common.saving : t.review.saveDraft}
          </button>
          <button type="submit" className="btn min-h-16" aria-disabled={pending !== null}>
            {pending === "publish" ? t.review.publishing : t.review.publish}
          </button>
        </div>
      </footer>
      {dialog === "delete" ? (
        <DeleteDialog
          title={t.remove.draftTitle}
          pending={pending === "delete"}
          onClose={() => setDialog(null)}
          onDelete={remove}
        >
          {t.remove.draftText}
        </DeleteDialog>
      ) : null}
    </form>
  );
}
