import "server-only";
import { createClothsyProvider } from "./clothsy";
import { createGeminiProvider } from "./gemini";
import { mockCutout } from "./mock/cutout";
import { mockOnModel } from "./mock/on-model";
import { mockVision } from "./mock/vision";
import { offCutout, offOnModel, offVision } from "./off";
import type { CutoutProvider, OnModelProvider, VisionProvider } from "./types";
import { u2netpCutout } from "./u2netp";

// To add a provider: write one file and add one entry to its registry.
type Entry<T> = { create: (key: string) => T; keyEnv?: string };
type Registry<T> = Record<string, Entry<T>>;

const cutoutProviders: Registry<CutoutProvider> = {
  u2netp: { create: () => u2netpCutout },
};
const onModelProviders: Registry<OnModelProvider> = {
  clothsy: { keyEnv: "CLOTHSY_API_KEY", create: (apiKey) => createClothsyProvider({ apiKey }) },
};
const visionProviders: Registry<VisionProvider> = {
  gemini: {
    keyEnv: "VISION_API_KEY",
    create: (apiKey) => createGeminiProvider({ apiKey, model: process.env.AI_VISION_MODEL }),
  },
};

function select<T>(providerEnv: string, registry: Registry<T>, mock: T, off: T): T {
  const name = process.env[providerEnv]?.trim().toLowerCase();
  if (!name || name === "mock") return mock;
  if (name === "off") return off;
  // Values are never logged: a key could have been pasted into the wrong variable.
  if (!Object.hasOwn(registry, name)) {
    console.warn(`[ai] ${providerEnv} names an unknown provider; using the mock.`);
    return mock;
  }
  const { keyEnv, create } = registry[name];
  if (!keyEnv) return create("");
  const key = process.env[keyEnv]?.trim();
  if (!key) {
    console.warn(`[ai] ${providerEnv} names a real provider but ${keyEnv} is empty; using the mock.`);
    return mock;
  }
  return create(key);
}

export const getCutoutProvider = (): CutoutProvider =>
  select("AI_CUTOUT_PROVIDER", cutoutProviders, mockCutout, offCutout);
export const getOnModelProvider = (): OnModelProvider =>
  select("AI_ON_MODEL_PROVIDER", onModelProviders, mockOnModel, offOnModel);
export const getVisionProvider = (): VisionProvider =>
  select("AI_VISION_PROVIDER", visionProviders, mockVision, offVision);
