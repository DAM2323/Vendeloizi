"use client";

import { useEffect, useRef } from "react";
import type { ModelId } from "@/lib/shared/constants";
import { MODEL_NAMES } from "@/lib/shared/i18n/models";
import { useT } from "@/components/ui/i18n";
import { ModelOption, ModelThumb } from "@/components/ui/model-picker";

/** The customer chooses who wears the clothes. One choice for the whole store. */
export function SeeItOn({
  models,
  chosen,
  onChoose,
  count,
  total,
}: {
  models: ModelId[];
  chosen: ModelId | null;
  onChoose: (modelId: ModelId | null) => void;
  /** How many of the garments on screen have a preview on the chosen model. */
  count: number;
  total: number;
}) {
  const t = useT();
  const row = useRef<HTMLDivElement>(null);

  // A remembered choice may be past the edge of a narrow screen.
  useEffect(() => {
    const box = row.current;
    const tile = box?.querySelector<HTMLElement>("input:checked")?.parentElement;
    if (!box || !tile) return;
    const past = tile.offsetLeft + tile.offsetWidth - box.clientWidth;
    if (past > 0) box.scrollLeft = past + 32;
  }, []);

  return (
    <section aria-labelledby="see-it-on" className="bg-ground">
      <div className="mx-auto grid max-w-6xl gap-x-10 gap-y-3 px-4 py-4 xl:grid-cols-[minmax(15rem,20rem)_1fr] xl:grid-rows-[auto_1fr] xl:py-6">
        <h2 id="see-it-on" className="sign text-2xl xl:self-end lg:text-[1.75rem]">
          {t.seeItOn.title}
        </h2>
        <div
          ref={row}
          role="radiogroup"
          aria-labelledby="see-it-on"
          aria-describedby="see-it-on-note"
          className="relative -mx-4 flex gap-1.5 overflow-x-auto px-3 pt-1.5 pb-2 [scrollbar-width:none] xl:row-span-2 xl:mx-0 xl:flex-wrap xl:gap-x-2 xl:gap-y-4 xl:overflow-visible xl:px-0"
        >
          <ModelOption group="see-it-on" label={t.seeItOn.any} checked={chosen === null} onChange={() => onChoose(null)}>
            {models.slice(0, 2).map((id) => (
              <ModelThumb key={id} modelId={id} className="h-full w-1/2" />
            ))}
          </ModelOption>
          {models.map((id) => (
            <ModelOption
              key={id}
              group="see-it-on"
              label={MODEL_NAMES[id]}
              description={t.models[id]}
              checked={chosen === id}
              onChange={() => onChoose(id)}
            >
              <ModelThumb modelId={id} className="size-full" />
            </ModelOption>
          ))}
        </div>
        <div>
          <p role="status">{chosen ? t.seeItOn.showing(count, total) : t.seeItOn.start}</p>
          <p id="see-it-on-note" className="mt-1 text-base text-soft">
            {t.seeItOn.note}
          </p>
        </div>
      </div>
    </section>
  );
}
