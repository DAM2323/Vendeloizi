import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Stops `next dev` from writing instruction files into the repository.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // Bundling would break the paths the runtime uses to load its WASM files.
  serverExternalPackages: ["onnxruntime-web"],
  // Assets, weights and WASM are read with fs, so tracing cannot discover them.
  outputFileTracingIncludes: {
    // A glob: "[jobId]" would be read as a character class and match nothing.
    "/api/ai/jobs/*/advance": [
      "./lib/ai/assets/**/*",
      "./node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.{mjs,wasm}",
    ],
  },
};

export default nextConfig;
