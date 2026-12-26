"use client";

import { createContext, useContext, type ReactNode } from "react";
import { modelThumbnailPath, type ModelId } from "@/lib/shared/constants";

/** The development gallery swaps this to show drawings: the photos exist only for available models. */
export const ModelSourceContext = createContext<typeof modelThumbnailPath>(modelThumbnailPath);

/** Decorative: the name of the model is always written next to it. */
export function ModelThumb({ modelId, className = "" }: { modelId: ModelId; className?: string }) {
  const source = useContext(ModelSourceContext);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={source(modelId)}
      alt=""
      width={192}
      height={192}
      decoding="async"
      className={`bg-cutout object-cover object-top ${className}`}
    />
  );
}

/** One person to choose. A native radio covers the whole tile, so arrows, labels and touch work by themselves. */
export function ModelOption({
  group,
  label,
  description,
  checked,
  onChange,
  children,
}: {
  group: string;
  label: string;
  /** Read aloud after the label, for whoever cannot see the picture. */
  description?: string;
  checked: boolean;
  onChange: () => void;
  children: ReactNode;
}) {
  return (
    <label className="relative flex w-23 shrink-0 flex-col items-center gap-1.5 text-center lg:w-24">
      <input
        type="radio"
        name={group}
        className="peer absolute inset-0 z-10 size-full cursor-pointer opacity-0"
        checked={checked}
        onChange={onChange}
      />
      <span
        aria-hidden="true"
        className={`flex size-20 overflow-hidden rounded-control border-2 border-ink bg-cutout peer-focus-visible:outline-3 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-ink lg:size-22 ${
          checked ? "ring-4 ring-tarp" : ""
        }`}
      >
        {children}
      </span>
      <span className={`max-w-full px-1 py-1 text-[0.9375rem] leading-tight font-bold ${checked ? "cut -rotate-1" : ""}`}>
        {label}
        {description ? <span className="sr-only">, {description}</span> : null}
      </span>
    </label>
  );
}
