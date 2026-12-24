import { AiProviderError, type CutoutProvider, type OnModelProvider, type VisionProvider } from "./types";

const refuse = async (): Promise<never> => {
  throw new AiProviderError("AI_NOT_CONFIGURED", false);
};
const base = { id: "off", isMock: false } as const;

export const offCutout: CutoutProvider = { ...base, removeBackground: refuse };
export const offOnModel: OnModelProvider = { ...base, start: refuse, poll: refuse };
export const offVision: VisionProvider = { ...base, suggest: refuse };
