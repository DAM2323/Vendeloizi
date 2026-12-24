import { PICKED_FILE_MAX_BYTES, UPLOAD_MAX_BYTES, UPLOAD_MAX_SIDE } from "@/lib/shared/constants";

export type PhotoProblem = "too_heavy" | "unreadable" | "heic";

export class PhotoError extends Error {
  constructor(readonly problem: PhotoProblem) {
    super(problem);
    this.name = "PhotoError";
  }
}

async function isHeic(file: File): Promise<boolean> {
  if (/hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name)) return true;
  const head = new Uint8Array(await file.slice(4, 12).arrayBuffer());
  return /^ftyp(hei|hev|mif|msf)/.test(String.fromCharCode(...head));
}

/** An <img> applies the camera orientation in every current browser, and so does drawing it. */
async function decode(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw new Error("empty image");
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

const toJpeg = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));

/** Turns whatever the camera gives into an upright JPEG that fits the upload limits. */
export async function preparePhoto(file: File): Promise<Blob> {
  if (file.size > PICKED_FILE_MAX_BYTES) throw new PhotoError("too_heavy");
  let image: HTMLImageElement;
  try {
    image = await decode(file);
  } catch {
    throw new PhotoError((await isHeic(file).catch(() => false)) ? "heic" : "unreadable");
  }
  const scale = Math.min(1, UPLOAD_MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new PhotoError("unreadable");
  context.fillStyle = "#fff"; // transparent images would turn black in a JPEG
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.86, 0.72, 0.55]) {
    const blob = await toJpeg(canvas, quality);
    if (!blob) throw new PhotoError("unreadable");
    if (blob.size <= UPLOAD_MAX_BYTES) return blob;
  }
  throw new PhotoError("too_heavy");
}
