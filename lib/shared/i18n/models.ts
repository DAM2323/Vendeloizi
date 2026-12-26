import type { ModelId } from "../constants";
import type { Dict } from "./index";

/** What people read on screen, the same in every language. The AI-generated models are not real people. */
export const MODEL_NAMES: Record<ModelId, string> = {
  womenswear: "Ana",
  menswear: "Luis",
  woman_curvy: "Carla",
  woman_senior: "Rosa",
  man_broad: "Bruno",
  woman_deep: "Maya",
};

/** For whoever cannot see the picture: "Rosa, older woman with grey hair". */
export const describeModel = (t: Dict, modelId: ModelId) => `${MODEL_NAMES[modelId]}, ${t.models[modelId]}`;
