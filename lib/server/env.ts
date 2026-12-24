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

export function aiLimits(): AiLimits {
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
  return { store: read("store"), global: read("global") };
}
