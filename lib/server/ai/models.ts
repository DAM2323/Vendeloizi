import "server-only";
import { AVAILABLE_MODEL_IDS, type ModelId } from "@/lib/shared/constants";

export const isModelAvailable = (modelId: ModelId) => AVAILABLE_MODEL_IDS.includes(modelId);
