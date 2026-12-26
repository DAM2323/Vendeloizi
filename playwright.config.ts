import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "@playwright/test";

const ROOT = fileURLToPath(new URL(".", import.meta.url));
const PORT = 3400;
const PORT_AI_FAILING = 3401;
const PORT_SUGGESTIONS_OFF = 3402;

// Load local secrets without printing them. Variables already set in the shell win.
if (existsSync(`${ROOT}.env.local`)) process.loadEnvFile(`${ROOT}.env.local`);

// The suite creates and deletes accounts, so it may only ever touch a local Supabase.
function assertLocalSupabase(): void {
  let host = "";
  try {
    host = new URL(process.env.SUPABASE_URL ?? "").hostname;
  } catch {
    throw new Error("SUPABASE_URL is missing or invalid. The e2e suite runs only against a local Supabase.");
  }
  if (!["127.0.0.1", "localhost", "[::1]"].includes(host)) {
    throw new Error("Refusing to run e2e: SUPABASE_URL is not a local address.");
  }
}
assertLocalSupabase();

if (!existsSync(`${ROOT}.next/BUILD_ID`)) {
  throw new Error("No production build found. Run `npm run build` before `npm run test:e2e`.");
}

// The shared demo of the suite. tests/e2e/demo.spec.ts creates and deletes this store, and no other file may use it.
process.env.DEMO_STORE_SLUG = "e2e-demo-shop";

// Every provider is the mock, and no real key is passed on. Latency is shortened so the suite fits in about two minutes.
const aiEnv = {
  AI_ON_MODEL_PROVIDER: "mock",
  AI_CUTOUT_PROVIDER: "mock",
  AI_VISION_PROVIDER: "mock",
  CLOTHSY_API_KEY: "",
  VISION_API_KEY: "",
  CUTOUT_API_KEY: "",
  MOCK_AI_LATENCY_MS: "800",
  MOCK_AI_FAIL: "",
  DEMO_STORE_SLUG: process.env.DEMO_STORE_SLUG,
  // The simulated payment, never the real service.
  PAYMENTS_PROVIDER: "mock",
  MERCADOPAGO_ACCESS_TOKEN: "",
  MERCADOPAGO_WEBHOOK_SECRET: "",
  // Shared local database: keep the global counters out of the way of repeated runs.
  AI_GLOBAL_DAILY_LIMIT_CUTOUT: "100000",
  AI_GLOBAL_DAILY_LIMIT_SUGGEST: "100000",
  AI_GLOBAL_DAILY_LIMIT_ON_MODEL: "100000",
};

const mobile = {
  browserName: "chromium" as const,
  viewport: { width: 360, height: 740 },
  isMobile: true,
  hasTouch: true,
  // The interface follows the browser. The suite reads English in the light theme unless a file says otherwise.
  locale: "en-US",
  colorScheme: "light" as const,
  trace: "off" as const,
  video: "off" as const,
  screenshot: "only-on-failure" as const,
};

export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "**/*.spec.ts",
  outputDir: "test-results",
  fullyParallel: false,
  workers: 2,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  projects: [
    {
      name: "mobile",
      testIgnore: /(ai-failure|suggestions-off)\.spec\.ts/,
      use: { ...mobile, baseURL: `http://127.0.0.1:${PORT}` },
    },
    {
      name: "mobile-ai-failing",
      testMatch: /ai-failure\.spec\.ts/,
      use: { ...mobile, baseURL: `http://127.0.0.1:${PORT_AI_FAILING}` },
    },
    {
      name: "mobile-suggestions-off",
      testMatch: /suggestions-off\.spec\.ts/,
      use: { ...mobile, baseURL: `http://127.0.0.1:${PORT_SUGGESTIONS_OFF}` },
    },
  ],
  webServer: [
    {
      command: `npx next start -p ${PORT}`,
      cwd: ROOT,
      url: `http://127.0.0.1:${PORT}/login`,
      reuseExistingServer: false,
      env: aiEnv,
      stdout: "ignore",
      stderr: "pipe",
      timeout: 120_000,
    },
    {
      command: `npx next start -p ${PORT_AI_FAILING}`,
      cwd: ROOT,
      url: `http://127.0.0.1:${PORT_AI_FAILING}/login`,
      reuseExistingServer: false,
      env: { ...aiEnv, MOCK_AI_FAIL: "cutout,suggest,on_model" },
      stdout: "ignore",
      stderr: "pipe",
      timeout: 120_000,
    },
    {
      command: `npx next start -p ${PORT_SUGGESTIONS_OFF}`,
      cwd: ROOT,
      url: `http://127.0.0.1:${PORT_SUGGESTIONS_OFF}/login`,
      reuseExistingServer: false,
      env: { ...aiEnv, AI_VISION_PROVIDER: "off" },
      stdout: "ignore",
      stderr: "pipe",
      timeout: 120_000,
    },
  ],
});
