// Background removal on the server with U-2-Net (small). See assets/u2netp/NOTICE.md.
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { InferenceSession } from "onnxruntime-web";
import sharp from "sharp";
import { AiProviderError, type CutoutProvider } from "./types";
import { abortable, throwIfAborted } from "./util";

const SIDE = 320;
const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];
// Share of foreground pixels outside which the mask cannot be a garment photo.
const MIN_FOREGROUND = 0.01;
const MAX_FOREGROUND = 0.98;

let loading: Promise<{ ort: typeof import("onnxruntime-web"); session: InferenceSession }> | undefined;
let queue: Promise<unknown> = Promise.resolve();

function load() {
  loading ??= (async () => {
    const ort = await import("onnxruntime-web");
    ort.env.wasm.numThreads = 1;
    const model = await readFile(path.join(process.cwd(), "lib", "ai", "assets", "u2netp", "u2netp.onnx"));
    return { ort, session: await ort.InferenceSession.create(model, { executionProviders: ["wasm"] }) };
  })().catch((error) => {
    loading = undefined;
    throw error;
  });
  return loading;
}

/** Returns a 320x320 foreground probability map. */
async function predict(bytes: Uint8Array, signal: AbortSignal): Promise<Float32Array> {
  const rgb = await sharp(bytes)
    .rotate()
    .flatten({ background: "#ffffff" })
    .toColourspace("srgb")
    .resize(SIDE, SIDE, { fit: "fill" })
    .raw()
    .toBuffer();
  const area = SIDE * SIDE;
  const peak = rgb.reduce((max, v) => (v > max ? v : max), 1);
  const input = new Float32Array(3 * area);
  for (let i = 0; i < area; i++) {
    for (let c = 0; c < 3; c++) input[c * area + i] = (rgb[i * 3 + c] / peak - MEAN[c]) / STD[c];
  }
  const { ort, session } = await load();
  // A WASM session cannot run two inferences at once.
  const run = queue.then(async () => {
    throwIfAborted(signal);
    const feeds = { [session.inputNames[0]]: new ort.Tensor("float32", input, [1, 3, SIDE, SIDE]) };
    const outputs = await session.run(feeds);
    return Float32Array.from((outputs[session.outputNames[0]].data as Float32Array).subarray(0, area));
  });
  queue = run.catch(() => {});
  return run;
}

/** Turns the model output into an 8 bit mask, rejecting masks that would ruin the photo. */
export function toMask(prediction: Float32Array): Uint8Array {
  let min = Infinity;
  let max = -Infinity;
  for (const v of prediction) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const failed = new AiProviderError("AI_PROVIDER_FAILED", false);
  // Without a confident pixel, stretching the range would only amplify noise.
  if (!(max >= 0.5) || max === min) throw failed;
  const mask = new Uint8Array(prediction.length);
  let foreground = 0;
  for (let i = 0; i < prediction.length; i++) {
    mask[i] = Math.round(((prediction[i] - min) / (max - min)) * 255);
    if (mask[i] > 127) foreground++;
  }
  const share = foreground / prediction.length;
  if (share < MIN_FOREGROUND || share > MAX_FOREGROUND) throw failed;
  return mask;
}

export const u2netpCutout: CutoutProvider = {
  id: "u2netp",
  isMock: false,
  async removeBackground(image, signal) {
    throwIfAborted(signal);
    const work = async () => {
      const mask = toMask(await predict(image.bytes, signal));
      throwIfAborted(signal);

      const meta = await sharp(image.bytes).metadata();
      const { width, height } = meta.autoOrient;
      const alpha = await sharp(mask, { raw: { width: SIDE, height: SIDE, channels: 1 } })
        .resize(width, height, { fit: "fill" })
        .toColourspace("b-w")
        .raw()
        .toBuffer();
      if (meta.hasAlpha) {
        const own = await sharp(image.bytes).rotate().extractChannel("alpha").raw().toBuffer();
        for (let i = 0; i < alpha.length; i++) alpha[i] = Math.min(alpha[i], own[i]);
      }
      throwIfAborted(signal);

      // joinChannel only adds alpha to a three channel image, so anything else is converted first.
      // RGB sources keep their own values and colour profile.
      let rgb: Uint8Array = image.bytes;
      if (meta.hasAlpha || meta.space !== "srgb") {
        let flat = sharp(image.bytes).rotate().removeAlpha();
        flat = meta.space === "srgb" ? flat.keepIccProfile() : flat.toColourspace("srgb");
        rgb = await flat.png().toBuffer();
      }
      const bytes = await sharp(rgb)
        .rotate()
        .keepIccProfile()
        .joinChannel(alpha, { raw: { width, height, channels: 1 } })
        .webp({ lossless: true, effort: 2 })
        .toBuffer();
      return { bytes: new Uint8Array(bytes), mimeType: "image/webp" as const, width, height };
    };
    try {
      return await abortable(work(), signal);
    } catch (error) {
      if (error instanceof AiProviderError) throw error;
      console.error("[ai] u2netp failed:", error instanceof Error ? error.message : "unknown error");
      throw new AiProviderError("AI_PROVIDER_FAILED", false);
    }
  },
};
