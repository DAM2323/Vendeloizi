import "server-only";
import { z } from "zod";
import { AI_STEPS, type AiStep } from "@/lib/shared/constants";

const supabaseSchema = z.object({
  SUPABASE_URL: z.url(),
  SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  SUPABASE_SECRET_KEY: z.string().min(1),
});

// Only names are reported: a zod error must never echo a secret.
export function supabaseEnv(): z.infer<typeof supabaseSchema> {
  const result = supabaseSchema.safeParse(process.env);
  if (result.success) return result.data;
  const names = [...new Set(result.error.issues.map((i) => i.path.join(".")))];
  throw new Error(`Missing or invalid environment variables: ${names.join(", ")}`);
}

export type AiLimits = { store: Record<AiStep, number>; global: Record<AiStep, number> };

const DEFAULT_LIMITS: AiLimits = {
  store: { cutout: 30, suggest: 30, on_model: 10 },
  global: { cutout: 200, suggest: 200, on_model: 15 },
};

export function aiLimits({ demo = false }: { demo?: boolean } = {}): AiLimits {
  const read = (scope: keyof AiLimits) =>
    Object.fromEntries(
      AI_STEPS.map((step) => {
        const name = `AI_${scope.toUpperCase()}_DAILY_LIMIT_${step.toUpperCase()}`;
        const raw = process.env[name]?.trim();
        const value = raw ? Number(raw) : DEFAULT_LIMITS[scope][step];
        if (!Number.isInteger(value) || value < 0) {
          throw new Error(`Missing or invalid environment variables: ${name}`);
        }
        return [step, value];
      }),
    ) as Record<AiStep, number>;
  const limits = { store: read("store"), global: read("global") };
  if (demo) limits.store.on_model = Math.min(limits.store.on_model, demoOnModelLimit());
  return limits;
}

function demoOnModelLimit(): number {
  const raw = process.env.AI_DEMO_DAILY_LIMIT_ON_MODEL?.trim();
  const value = raw ? Number(raw) : 3;
  if (!Number.isInteger(value) || value < 0) {
    throw new Error("Missing or invalid environment variables: AI_DEMO_DAILY_LIMIT_ON_MODEL");
  }
  return value;
}

export const DEFAULT_DEMO_STORE_SLUG = "urban-rack-shop";

/** false only when name suggestions are switched off. Then no screen may promise them. */
export function suggestionsEnabled(): boolean {
  return process.env.AI_VISION_PROVIDER?.trim().toLowerCase() !== "off";
}

/** null when the shared demo is switched off. */
export function demoStoreSlug(): string | null {
  const slug = process.env.DEMO_STORE_SLUG?.trim() || DEFAULT_DEMO_STORE_SLUG;
  return slug === "off" ? null : slug;
}
