import "server-only";
import sharp from "sharp";
import type { ImageBytes } from "@/lib/ai/types";
import { UPLOAD_MAX_BYTES, UPLOAD_MAX_SIDE } from "@/lib/shared/constants";

const MAX_PIXELS = 40_000_000;

/** The type according to the first bytes; names and headers are not trusted. */
export function sniffImage(b: Uint8Array): ImageBytes["mimeType"] | null {
  const at = (offset: number, ...values: number[]) => values.every((v, i) => b[offset + i] === v);
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  return null;
}

export type PreparedUpload =
  | { ok: true; bytes: Uint8Array; width: number; height: number }
  | { ok: false; code: "FILE_TOO_LARGE" | "UNSUPPORTED_FILE" | "INVALID_IMAGE" };

/** Re-encodes every photo: applies orientation, caps the size and drops EXIF, including GPS. */
export async function prepareUpload(input: Uint8Array): Promise<PreparedUpload> {
  if (input.byteLength > UPLOAD_MAX_BYTES) return { ok: false, code: "FILE_TOO_LARGE" };
  if (!sniffImage(input)) return { ok: false, code: "UNSUPPORTED_FILE" };
  try {
    const { data, info } = await sharp(input, { limitInputPixels: MAX_PIXELS })
      .rotate()
      .resize({ width: UPLOAD_MAX_SIDE, height: UPLOAD_MAX_SIDE, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 85 })
      .toBuffer({ resolveWithObject: true });
    return { ok: true, bytes: new Uint8Array(data), width: info.width, height: info.height };
  } catch {
    return { ok: false, code: "INVALID_IMAGE" };
  }
}
