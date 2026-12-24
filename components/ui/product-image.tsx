"use client";

import { createContext, useContext } from "react";
import { imageUrl } from "@/lib/shared/format";
import type { ProductImage } from "@/lib/shared/types";

/** The development gallery swaps this to show drawings instead of stored images. */
export const ImageSourceContext = createContext<typeof imageUrl>(imageUrl);

export function imageLabel(image: ProductImage): string {
  if (image.isMock) return "Mock preview, not real AI";
  if (image.kind === "on_model") return "AI preview";
  return image.kind === "cutout" ? "Clean background" : "Real photo";
}

export function imageAlt(image: ProductImage, name: string): string {
  if (image.kind === "on_model") {
    return image.isMock ? `Mock preview of ${name} on a model` : `AI-generated preview of ${name} on a model`;
  }
  if (image.kind === "cutout") {
    return image.isMock ? `Mock preview of ${name} with a clean background` : `${name} with its background removed`;
  }
  return `Real photo of ${name}`;
}

export function findImage(images: ProductImage[], kind: ProductImage["kind"]): ProductImage | undefined {
  return images.find((image) => image.kind === kind);
}

/** Plain <img>: an optimizer would re-encode the file and drop the tag that marks it as AI made. */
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
  const source = useContext(ImageSourceContext);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={source(image.id, image.kind === "on_model" ? undefined : size)}
      alt={imageAlt(image, name)}
      width={image.width}
      height={image.height}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      className={className}
    />
  );
}
