// Validates the model photos, writes public/models/{id}.jpg and updates AVAILABLE_MODEL_IDS.
// Run after adding or replacing a photo: npx tsx scripts/model-thumbnails.ts
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { MODEL_IDS, type ModelId } from "../lib/shared/constants";

const SIZE = 192;
const MAX_BYTES = 4_000_000;
const MIN_HEIGHT = 1100;
const root = path.join(import.meta.dirname, "..");
const photoPath = (id: ModelId) => path.join(root, "lib", "ai", "assets", "models", `${id}.jpg`);
const thumbPath = (id: ModelId) => path.join(root, "public", "models", `${id}.jpg`);
const constantsPath = path.join(root, "lib", "shared", "constants.ts");

async function thumbnail(id: ModelId): Promise<Buffer> {
  const bytes = await readFile(photoPath(id));
  const fail = (why: string) => new Error(`${id}.jpg ${why}. See lib/ai/assets/models/README.md.`);
  const { format, width, height, orientation } = await sharp(bytes).metadata();
  if (format !== "jpeg") throw fail("is not a JPEG");
  if (bytes.byteLength > MAX_BYTES) throw fail("is larger than 4 MB");
  if ((orientation ?? 1) !== 1) throw fail("relies on an EXIF rotation; save it upright");
  if (!width || !height || height < MIN_HEIGHT) throw fail(`is shorter than ${MIN_HEIGHT} px`);
  if (height <= width) throw fail("is not a portrait");

  // The plain studio background is trimmed to find the person, then head and torso are cut out.
  const bounds = async (image: Buffer) => {
    const { info } = await sharp(image).trim({ threshold: 25 }).toBuffer({ resolveWithObject: true });
    return { ...info, left: -(info.trimOffsetLeft ?? 0), top: -(info.trimOffsetTop ?? 0) };
  };
  const body = await bounds(bytes);
  if (body.height < height * 0.6) throw fail("does not show a full body on a plain background");
  // The head alone gives the centre: a floor shadow would pull the body box to one side.
  const head = await bounds(
    await sharp(bytes)
      .extract({ left: 0, top: body.top, width, height: Math.round(body.height * 0.1) })
      .png()
      .toBuffer(),
  );
  const side = Math.min(width, Math.round(body.height * 0.42));
  const clamp = (value: number, max: number) => Math.max(0, Math.min(Math.round(value), max));
  return sharp(bytes)
    .extract({
      left: clamp(head.left + head.width / 2 - side / 2, width - side),
      top: clamp(body.top - side * 0.08, height - side),
      width: side,
      height: side,
    })
    .resize(SIZE, SIZE)
    .jpeg({ quality: 82 })
    .toBuffer();
}

const available = MODEL_IDS.filter((id) => existsSync(photoPath(id)));
// Everything is validated before anything is written.
const thumbnails = await Promise.all(available.map(async (id) => [id, await thumbnail(id)] as const));
await mkdir(path.join(root, "public", "models"), { recursive: true });
await Promise.all(thumbnails.map(([id, bytes]) => writeFile(thumbPath(id), bytes)));
await Promise.all(MODEL_IDS.filter((id) => !available.includes(id)).map((id) => rm(thumbPath(id), { force: true })));

const constants = await readFile(constantsPath, "utf8");
const line = /(export const AVAILABLE_MODEL_IDS: readonly ModelId\[\] = )\[[^\]]*\];/;
if (!line.test(constants)) throw new Error("AVAILABLE_MODEL_IDS was not found in lib/shared/constants.ts.");
await writeFile(constantsPath, constants.replace(line, `$1[${available.map((id) => `"${id}"`).join(", ")}];`));

const missing = MODEL_IDS.filter((id) => !available.includes(id));
console.log(`Thumbnails written for: ${available.join(", ") || "none"}.`);
if (missing.length) console.log(`Not offered until their photo is added: ${missing.join(", ")}.`);
