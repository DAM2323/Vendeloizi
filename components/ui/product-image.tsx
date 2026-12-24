"use client";

import { createContext, useContext } from "react";
import type { Dict } from "@/lib/shared/i18n";
import { imageUrl } from "@/lib/shared/format";
import type { ProductImage } from "@/lib/shared/types";
import { useT } from "./i18n";

/** The development gallery swaps this to show drawings instead of stored images. */
export const ImageSourceContext = createContext<typeof imageUrl>(imageUrl);

export function imageLabel(t: Dict, image: ProductImage): string {
  if (image.isMock) return t.images.mock;
  if (image.kind === "on_model") return t.images.onModel;
  return image.kind === "cutout" ? t.images.cutout : t.images.original;
}

export function imageAlt(t: Dict, image: ProductImage, name: string): string {
  if (image.kind === "on_model") {
    return image.isMock ? t.images.onModelMockAlt(name) : t.images.onModelAlt(name);
  }
  if (image.kind === "cutout") {
    return image.isMock ? t.images.cutoutMockAlt(name) : t.images.cutoutAlt(name);
  }
  return t.images.originalAlt(name);
}

export function findImage(images: ProductImage[], kind: ProductImage["kind"]): ProductImage | undefined {
  return images.find((image) => image.kind === kind);
}

/**
 * Plain <img>: an optimizer would re-encode the file and drop the tag that marks it as AI made.
 * A cutout is transparent, so it sits on a light background in both themes.
 */
export function ProductImg({
  image,
  name,
  size = 960,
  eager = false,
  className = "",
}: {
  image: ProductImage;
  name: string;
  size?: 480 | 960;
  eager?: boolean;
  className?: string;
}) {
  const t = useT();
  const source = useContext(ImageSourceContext);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={source(image.id, image.kind === "on_model" ? undefined : size)}
      alt={imageAlt(t, image, name)}
      width={image.width}
      height={image.height}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      className={`${image.kind === "cutout" ? "bg-cutout" : "bg-ground"} ${className}`}
    />
  );
}
