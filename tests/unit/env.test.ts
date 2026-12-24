import { afterEach, describe, expect, it, vi } from "vitest";
import { suggestionsEnabled } from "../../lib/server/env";

afterEach(() => vi.unstubAllEnvs());

describe("suggestionsEnabled", () => {
  // Same reading as the provider selector: anything that is not "off" ends in the mock or in a real provider.
  it.each([
    ["off", false],
    [" OFF ", false],
    ["mock", true],
    ["gemini", true],
    ["", true],
    [undefined, true],
  ])("AI_VISION_PROVIDER=%j gives %s", (value, enabled) => {
    vi.stubEnv("AI_VISION_PROVIDER", value);
    expect(suggestionsEnabled()).toBe(enabled);
  });
});
