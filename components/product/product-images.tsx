"use client";

import type { ReactNode } from "react";
import { errorText } from "@/lib/shared/i18n";
import type { AppError } from "@/lib/shared/result";
import type { AiJobView, AiProgress, ProductImage } from "@/lib/shared/types";
import { isActive } from "@/components/ai/use-ai-progress";
import { useT } from "@/components/ui/i18n";
import { findImage, imageLabel, ProductImg } from "@/components/ui/product-image";
import type { ProductDraft } from "./use-product-draft";

function Frame({ image, name, tag }: { image: ProductImage; name: string; tag: ReactNode }) {
  return (
    <figure className="relative min-w-0 pb-2">
      <ProductImg image={image} name={name} eager className="aspect-[3/4] w-full object-contain" />
      {tag}
    </figure>
  );
}

export function ImageTag({ image }: { image: ProductImage }) {
  const t = useT();
  const card = image.kind === "original" ? "cut-ink rotate-1" : "cut-pink -rotate-2";
  return (
    <figcaption
      className={`sign cut absolute bottom-0 -left-1 max-w-full px-3 pt-1.5 pb-2 ${image.isMock ? "text-base" : "text-xl"} ${card}`}
    >
      {imageLabel(t, image)}
    </figcaption>
  );
}

function PreviewSlot({
  job,
  retry,
  retrying,
}: {
  job: AiJobView | undefined;
  retry: (job: AiJobView) => void;
  retrying: boolean;
}) {
  const t = useT();
  if (job && isActive(job)) {
    return (
      <div className="flex aspect-[3/4] flex-col justify-end gap-3 bg-ground p-3">
        <p className="font-bold">{t.images.making}</p>
        <p className="text-base">{t.images.makingText}</p>
        <div aria-hidden="true" className="working h-1.5" />
      </div>
    );
  }
  const skipped = !job || job.errorCode === "AI_NOT_CONFIGURED";
  return (
    <div className="flex aspect-[3/4] flex-col justify-end gap-1 overflow-auto border-2 border-dashed border-soft p-3">
      <p className="font-bold">{skipped ? t.images.skippedTitle : t.images.missingTitle}</p>
      <p className="text-base leading-snug">
        {skipped ? t.images.skippedText : t.errors[job.errorCode ?? "AI_PROVIDER_FAILED"]}
      </p>
      {job?.canRetry ? (
        <button type="button" className="btn-text self-start" aria-disabled={retrying} onClick={() => retry(job)}>
          {retrying ? t.common.retrying : t.common.retry}
        </button>
      ) : null}
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="flex min-h-14 cursor-pointer items-center justify-between gap-4 border-t-2 border-ink font-bold">
      {label}
      <input
        type="checkbox"
        role="switch"
        className="peer sr-only"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span
        aria-hidden="true"
        className="relative h-8 w-14 shrink-0 rounded-control border-2 border-ink bg-paper transition-colors peer-checked:bg-tarp peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink after:absolute after:inset-y-0.5 after:left-0.5 after:w-6 after:bg-ink after:transition-transform peer-checked:after:translate-x-6 peer-checked:after:bg-chalk motion-reduce:after:transition-none"
      />
    </label>
  );
}

/** The real photo and the AI preview, always side by side, plus what the public store may show. */
export function ProductImages({
  progress,
  draft,
  readOnly = false,
  retryJob,
  retrying,
  retryError,
}: {
  progress: AiProgress;
  draft: ProductDraft;
  readOnly?: boolean;
  retryJob: (job: AiJobView) => void;
  retrying: string | null;
  retryError: AppError | null;
}) {
  const t = useT();
  const { values, set } = draft;
  const name = values.name.trim() || t.common.yourGarment;
  const original = findImage(progress.images, "original");
  const onModel = findImage(progress.images, "on_model");
  const cutout = findImage(progress.images, "cutout");
  const job = progress.jobs.find((item) => item.step === "on_model");
  return (
    <div>
      <div className="grid grid-cols-2 gap-2.5" aria-live="polite">
        {original ? <Frame image={original} name={name} tag={<ImageTag image={original} />} /> : null}
        {onModel ? (
          <Frame image={onModel} name={name} tag={<ImageTag image={onModel} />} />
        ) : (
          <PreviewSlot job={job} retry={retryJob} retrying={retrying !== null} />
        )}
      </div>
      {retryError ? (
        <p role="alert" className="mt-2 font-bold text-danger">
          {errorText(t, retryError)}
        </p>
      ) : null}
      {onModel ? (
        <p className="mt-2 text-base text-soft">{t.common.fitNote}</p>
      ) : null}
      {!readOnly && (onModel || cutout) ? (
        <div className="mt-3 border-b-2 border-ink">
          {onModel ? (
            <Toggle
              label={t.images.showOnModel}
              checked={values.showOnModel}
              onChange={(value) => set("showOnModel", value)}
            />
          ) : null}
          {cutout ? (
            <div>
              <Toggle
                label={t.images.useCutout}
                checked={values.showCutout}
                onChange={(value) => set("showCutout", value)}
              />
              <figure className="flex items-center gap-3 pb-3">
                <ProductImg image={cutout} name={name} size={480} className="size-20 border-2 border-ink object-contain" />
                <figcaption className="text-base text-soft">
                  {cutout.isMock ? imageLabel(t, cutout) : t.images.cutoutText}
                </figcaption>
              </figure>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
