import sharp from "sharp";
import type { ImageBytes } from "../types";

export const never = () => new AbortController().signal;

export async function picture(
  format: "jpeg" | "png" | "webp",
  width = 60,
  height = 80,
): Promise<ImageBytes> {
  const bytes = await sharp({ create: { width, height, channels: 3, background: "#c81e28" } })
    [format]()
    .toBuffer();
  return { bytes: new Uint8Array(bytes), mimeType: `image/${format}`, width, height };
}

/** Inserts an XMP APP1 segment right after the JPEG start marker. */
export function withXmp(jpeg: Uint8Array, xml: string): Uint8Array {
  const payload = Buffer.from(`http://ns.adobe.com/xap/1.0/\0${xml}`);
  const header = Buffer.from([0xff, 0xe1, (payload.length + 2) >> 8, (payload.length + 2) & 0xff]);
  return new Uint8Array(Buffer.concat([jpeg.subarray(0, 2), header, payload, jpeg.subarray(2)]));
}

export const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });
