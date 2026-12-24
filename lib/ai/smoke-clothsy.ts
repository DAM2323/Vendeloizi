// Free check:  npx tsx --env-file-if-exists=.env.local lib/ai/smoke-clothsy.ts
// Real try-on: add  --spend-one-credit path/to/garment.jpg
// Recover one: add  --resume=<try-on id>  (no new credit)
import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Clothsy, ClothsyError } from "clothsy-ai";
import { MODEL_IDS, type ModelId } from "@/lib/shared/constants";
import { createClothsyProvider, readModelPhoto } from "./clothsy";
import { AiProviderError } from "./types";
import { describeImage } from "./util";

const OUTPUT_DIR = ".smoke-output";
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const args = process.argv.slice(2);
  const spend = args.includes("--spend-one-credit");
  const resume = args.find((a) => a.startsWith("--resume="))?.slice("--resume=".length);
  const modelId = (args.find((a) => a.startsWith("--model="))?.slice("--model=".length) ?? "womenswear") as ModelId;
  const garmentPath = args.find((a) => !a.startsWith("--"));
  if (!MODEL_IDS.includes(modelId)) throw new Error(`--model must be one of: ${MODEL_IDS.join(", ")}`);

  let ready = true;
  for (const id of MODEL_IDS) {
    try {
      await readModelPhoto(id);
      console.log(`model photo ${id}: ok`);
    } catch {
      console.log(`model photo ${id}: NOT READY`);
      if (id === modelId) ready = false;
    }
  }

  const apiKey = process.env.CLOTHSY_API_KEY?.trim();
  if (!apiKey) {
    console.log("CLOTHSY_API_KEY: missing");
    process.exitCode = 1;
    return;
  }
  console.log("CLOTHSY_API_KEY: set");
  const credits = await new Clothsy({ apiKey, maxRetries: 1, timeoutMs: 10_000 }).account.credits();
  console.log(`credits left: ${credits}`);

  if (!spend && !resume) {
    console.log("Free check only. No try-on was started.");
    if (!ready) process.exitCode = 1;
    return;
  }

  const provider = createClothsyProvider({ apiKey });
  let providerJobId = resume;
  if (!providerJobId) {
    if (!garmentPath) throw new Error("Pass the garment photo path after --spend-one-credit.");
    if (!ready) throw new Error(`The ${modelId} model photo is not ready.`);
    if (!(credits >= 1)) throw new Error("No credits left.");
    const garment = await describeImage(new Uint8Array(await readFile(garmentPath)));
    if (!garment) throw new Error("The garment must be a JPEG, PNG or WebP image.");
    const input = { garment, modelId, idempotencyKey: `smoke-${randomUUID()}` };
    for (let attempt = 1; !providerJobId; attempt++) {
      try {
        ({ providerJobId } = await provider.start(input, AbortSignal.timeout(25_000)));
      } catch (error) {
        if (!(error instanceof AiProviderError && error.transient) || attempt >= 3) throw error;
        await sleep(error.retryAfterMs ?? 2000);
      }
    }
    console.log(`try-on started: ${providerJobId}`);
  }

  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline) {
    await sleep(3000);
    try {
      const result = await provider.poll(providerJobId, AbortSignal.timeout(25_000));
      if (result.status === "pending") continue;
      if (result.status === "failed") throw new AiProviderError(result.code, false);
      await mkdir(OUTPUT_DIR, { recursive: true });
      const extension = result.image.mimeType.split("/")[1];
      const file = path.join(OUTPUT_DIR, `tryon-${providerJobId.replace(/[^A-Za-z0-9_-]/g, "")}.${extension}`);
      await writeFile(file, result.image.bytes);
      console.log(`saved ${file} (${result.image.width}x${result.image.height}, ${result.image.bytes.byteLength} bytes)`);
      return;
    } catch (error) {
      if (!(error instanceof AiProviderError && error.transient)) throw error;
    }
  }
  throw new Error(`Timed out. Run again with --resume=${providerJobId}`);
}

main().catch((error: unknown) => {
  if (error instanceof ClothsyError) console.error(`Clothsy error: ${error.code} (${error.status ?? "no status"})`);
  else if (error instanceof AiProviderError) console.error(`Failed: ${error.code}`);
  else console.error(error instanceof Error ? error.message : "Unknown error");
  process.exitCode = 1;
});
