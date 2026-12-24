import sharp from "sharp";
import type { AiProviders } from "@/lib/server/ai/pipeline";
import { AiProviderError, type ImageBytes, type OnModelPoll } from "@/lib/ai/types";

export async function fakeImage(format: "png" | "jpeg", color = "#cc3366"): Promise<ImageBytes> {
  const base = sharp({ create: { width: 300, height: 400, channels: 3, background: color } });
  const bytes = await (format === "png" ? base.png() : base.jpeg()).toBuffer();
  return { bytes: new Uint8Array(bytes), mimeType: `image/${format}`, width: 300, height: 400 };
}

export const transient = (retryAfterMs?: number) => new AiProviderError("AI_UNAVAILABLE", true, retryAfterMs);

type StartInput = { idempotencyKey: string; garment: ImageBytes; title?: string; modelId: string };

/** Records every call; each behaviour can be swapped from a test. */
export function fakeProviders(options: { isMock?: boolean } = {}) {
  const isMock = options.isMock ?? false;
  const calls = { cutout: 0, suggest: 0, start: [] as StartInput[], poll: [] as string[] };
  const behaviour = {
    cutout: async (): Promise<ImageBytes> => fakeImage("png"),
    suggest: async (): Promise<unknown> => ({ name: "Blue tee", category: "t-shirt", color: "Blue" }),
    start: async (input: StartInput) => ({ providerJobId: `provider-${input.idempotencyKey}` }),
    poll: async (): Promise<OnModelPoll> => ({ status: "pending" }),
  };
  const providers: AiProviders = {
    cutout: () => ({
      id: "fake-cutout",
      isMock,
      removeBackground: () => {
        calls.cutout++;
        return behaviour.cutout();
      },
    }),
    vision: () => ({
      id: "fake-vision",
      isMock,
      suggest: () => {
        calls.suggest++;
        return behaviour.suggest() as never;
      },
    }),
    onModel: () => ({
      id: "fake-on-model",
      isMock,
      start: (input) => {
        calls.start.push(input);
        return behaviour.start(input);
      },
      poll: (id) => {
        calls.poll.push(id);
        return behaviour.poll();
      },
    }),
  };
  return { providers, calls, behaviour };
}
