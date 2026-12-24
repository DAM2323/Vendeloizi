import { productSuggestionSchema } from "@/lib/shared/schemas";
import type { VisionProvider } from "../types";
import { mockStep } from "./shared";

export const mockVision: VisionProvider = {
  id: "mock",
  isMock: true,
  async suggest(_image, signal) {
    await mockStep("suggest", signal);
    return productSuggestionSchema.parse({ name: "Sample garment", category: "other", color: null });
  },
};
