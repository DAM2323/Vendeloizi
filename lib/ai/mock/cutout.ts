import { AiProviderError, type CutoutProvider } from "../types";
import { mockStep, stamp } from "./shared";

export const mockCutout: CutoutProvider = {
  id: "mock",
  isMock: true,
  async removeBackground(image, signal) {
    await mockStep("cutout", signal);
    try {
      return await stamp(image.bytes, "webp");
    } catch {
      throw new AiProviderError("AI_PROVIDER_FAILED", false);
    }
  },
};
