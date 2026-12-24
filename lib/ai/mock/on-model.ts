import { randomUUID } from "node:crypto";
import { AiProviderError, type OnModelProvider } from "../types";
import { throwIfAborted } from "../util";
import { mockAsset, mockLatencyMs, mockShouldFail, stamp } from "./shared";

// Only keeps start() idempotent within a process; poll() needs nothing but the id.
const jobsByKey = new Map<string, string>();

export const mockOnModel: OnModelProvider = {
  id: "mock",
  isMock: true,
  async start({ idempotencyKey }, signal) {
    throwIfAborted(signal);
    let providerJobId = jobsByKey.get(idempotencyKey);
    if (!providerJobId) {
      providerJobId = `mock-${Date.now()}-${randomUUID()}`;
      jobsByKey.set(idempotencyKey, providerJobId);
      if (jobsByKey.size > 500) jobsByKey.delete(jobsByKey.keys().next().value!);
    }
    return { providerJobId };
  },
  async poll(providerJobId, signal) {
    throwIfAborted(signal);
    const startedAt = Number(/^mock-(\d+)-/.exec(providerJobId)?.[1]);
    if (!startedAt) throw new AiProviderError("AI_PROVIDER_FAILED", false);
    if (Date.now() < startedAt + mockLatencyMs()) return { status: "pending" };
    if (mockShouldFail("on_model")) return { status: "failed", code: "AI_PROVIDER_FAILED" };
    return { status: "succeeded", image: await stamp(await mockAsset("mock-silhouette.png"), "jpeg") };
  },
};
