"use client";

import type { ReactNode } from "react";
import type { ModelId } from "@/lib/shared/constants";
import { errorText } from "@/lib/shared/i18n";
import { MODEL_NAMES } from "@/lib/shared/i18n/models";
import type { ModelViews as Loaded, ProductImage } from "@/lib/shared/types";
import { useT } from "@/components/ui/i18n";
import { ModelThumb } from "@/components/ui/model-picker";
import { imageLabel, ProductImg } from "@/components/ui/product-image";
import { Toggle } from "@/components/ui/toggle";
import { isMaking, type ModelView, type useModelViews } from "./use-model-views";
import type { ProductDraft } from "./use-product-draft";

function ModelName({ modelId }: { modelId: ModelId }) {
  const t = useT();
  return (
    <>
      {MODEL_NAMES[modelId]}
      <span className="sr-only">, {t.models[modelId]}</span>
    </>
  );
}

const canAsk = (view: ModelView) => view.canRequest || view.canRetry;
const tileId = (view: ModelView) => `model-${view.modelId}`;

/** Nothing to show: no other model to try, or a visitor who cannot ask and has nothing more to see. */
export const hasModelViews = (views: ModelView[], readOnly: boolean) =>
  readOnly ? views.some((view) => view.imageId) : views.length > 0;

/** The garment on each model. The seller asks for one at a time, and every one says its cost before it is asked for. */
export function ModelViewsSection({
  loaded,
  state,
  images,
  name,
  main,
  draft,
  savedOn,
  readOnly = false,
}: {
  loaded: Loaded;
  state: ReturnType<typeof useModelViews>;
  /** Every image of the garment, for the size of each preview. */
  images: ProductImage[];
  name: string;
  /** The preview made when the garment was added. It comes first and cannot be asked for here. */
  main: ProductImage | undefined;
  draft: ProductDraft;
  /** Whether customers see the previews now, which is not what the switch says until it is saved. */
  savedOn: boolean;
  readOnly?: boolean;
}) {
  const t = useT();
  const { making, asking, error, last, make } = state;
  // Never offer again the model that the main preview already shows.
  const views = state.views.filter((view) => !main?.modelId || view.modelId !== main.modelId);
  const shown = readOnly ? views.filter((view) => view.imageId) : views;
  const busy = making.length > 0 || asking !== null;
  const none = loaded.leftToday <= 0;
  const open = views.some((view) => !view.imageId && !isMaking(view) && canAsk(view));
  const anyImage = main !== undefined || views.some((view) => view.imageId);
  const latest = making[0] ?? views.find((view) => view.modelId === last);
  const news = !latest
    ? ""
    : isMaking(latest)
      ? t.modelViews.makingFor(MODEL_NAMES[latest.modelId])
      : latest.imageId
        ? t.modelViews.readyFor(MODEL_NAMES[latest.modelId])
        : latest.status === "failed" && asking === null
          ? t.modelViews.failedFor(MODEL_NAMES[latest.modelId])
          : "";

  function ask(view: ModelView) {
    // The button is about to be replaced: keep the reader on this model.
    document.getElementById(tileId(view))?.focus({ preventScroll: true });
    void make(view);
  }

  const picture = (image: ProductImage) => (
    <div className="relative pb-2">
      <ProductImg image={image} name={name} className="aspect-[3/4] w-full object-contain" />
      <span className="tag cut cut-pink absolute bottom-0 -left-1 max-w-full -rotate-2 whitespace-normal">
        {imageLabel(t, image)}
      </span>
    </div>
  );
  const tile = (view: ModelView): ReactNode => {
    const model = MODEL_NAMES[view.modelId];
    if (view.imageId) {
      const size = images.find((image) => image.id === view.imageId);
      return picture({
        id: view.imageId,
        kind: "model_view",
        modelId: view.modelId,
        isMock: view.isMock,
        width: size?.width ?? 768,
        height: size?.height ?? 1024,
      });
    }
    const failed = view.status === "failed";
    const working = isMaking(view) || asking === view.modelId;
    return (
      <div
        className={`mb-2 flex aspect-[3/4] flex-col justify-end gap-2.5 p-2.5 ${
          failed && !working ? "border-2 border-dashed border-soft" : "bg-ground"
        }`}
      >
        {failed && !working ? (
          <p className="text-base leading-snug">{t.errors[view.errorCode ?? "AI_PROVIDER_FAILED"]}</p>
        ) : (
          <ModelThumb modelId={view.modelId} className="m-auto size-24 rounded-control border-2 border-ink xl:size-28" />
        )}
        {working ? (
          <>
            <p className="font-bold">{isMaking(view) ? t.modelViews.making : t.modelViews.asking}</p>
            <div aria-hidden="true" className="working h-1.5" />
          </>
        ) : none || !canAsk(view) ? null : (
          <button
            type="button"
            className="btn min-h-14 w-full flex-col gap-0 px-2 py-1.5 text-lg"
            aria-describedby="models-cost"
            aria-disabled={busy}
            onClick={() => !busy && ask(view)}
          >
            <span>
              {failed ? t.common.retry : t.modelViews.make}
              <span className="sr-only">
                {" "}
                {model}, {t.models[view.modelId]}.
              </span>
            </span>{" "}
            <span className="[font-family:var(--font-read)] text-[0.9375rem] font-bold">{t.modelViews.uses}</span>
          </button>
        )}
      </div>
    );
  };

  return (
    <section aria-labelledby="models-title">
      <h2 id="models-title" className="sign text-2xl">
        {t.modelViews.title}
      </h2>
      {readOnly ? null : <p className="mt-1">{t.modelViews.text}</p>}
      {!readOnly && open ? (
        <p id="models-cost" className="mt-2 border-l-4 border-ink pl-3 font-bold">
          {busy ? t.modelViews.wait : none ? t.modelViews.noneLeft : t.modelViews.cost(loaded.leftToday)}
        </p>
      ) : null}
      <p role="status" className="sr-only">
        {news}
      </p>
      <div role="alert">
        {error ? <p className="mt-2 font-bold text-danger">{errorText(t, error)}</p> : null}
      </div>
      <ul className="mt-4 grid grid-cols-2 gap-x-2.5 gap-y-5 sm:grid-cols-3 md:grid-cols-2 xl:grid-cols-3">
        {main ? (
          <li className="min-w-0">
            {picture(main)}
            <h3 className="mt-1 leading-tight font-bold">{main.modelId ? <ModelName modelId={main.modelId} /> : t.images.onModel}</h3>
          </li>
        ) : null}
        {shown.map((view) => (
          <li key={view.modelId} className="flex min-w-0 flex-col">
            {/* The name is read before the picture or the button, and sits below them on screen. */}
            <h3 id={tileId(view)} tabIndex={-1} className="order-2 mt-1 leading-tight font-bold">
              <ModelName modelId={view.modelId} />
            </h3>
            <div className="order-1">{tile(view)}</div>
          </li>
        ))}
      </ul>
      {!readOnly && anyImage ? (
        <div className="mt-4 border-b-2 border-ink">
          {savedOn ? null : (
            <p className="mb-3 border-l-4 border-ink pl-3 font-bold">
              {draft.values.showOnModel ? t.modelViews.save : t.modelViews.off}
            </p>
          )}
          <Toggle
            label={t.images.showOnModel}
            checked={draft.values.showOnModel}
            onChange={(value) => draft.set("showOnModel", value)}
          />
        </div>
      ) : null}
    </section>
  );
}
