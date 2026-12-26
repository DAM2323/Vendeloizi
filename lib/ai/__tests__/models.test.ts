import { existsSync } from "node:fs";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { AVAILABLE_MODEL_IDS, MODEL_IDS, modelThumbnailPath, UPLOAD_MODEL_CHOICES } from "@/lib/shared/constants";
import { requestModelViewSchema, uploadFieldsSchema } from "@/lib/shared/schemas";
import { modelPhotoPath, readModelPhoto } from "../clothsy";

const productId = "11111111-1111-4111-8111-111111111111";

describe("model photos", () => {
  it("offers exactly the models that have a photo (run scripts/model-thumbnails.ts)", () => {
    expect(AVAILABLE_MODEL_IDS).toEqual(MODEL_IDS.filter((id) => existsSync(modelPhotoPath(id))));
    expect(UPLOAD_MODEL_CHOICES).toEqual([...AVAILABLE_MODEL_IDS, "none"]);
  });

  it("has a usable photo and a 192 px thumbnail for each offered model, and no other thumbnail", async () => {
    for (const id of MODEL_IDS) {
      const thumb = `public${modelThumbnailPath(id)}`;
      if (!AVAILABLE_MODEL_IDS.includes(id)) {
        expect(existsSync(thumb)).toBe(false);
        continue;
      }
      await expect(readModelPhoto(id)).resolves.toBeInstanceOf(Uint8Array);
      expect(await sharp(thumb).metadata()).toMatchObject({ format: "jpeg", width: 192, height: 192 });
    }
  });

  it("rejects an upload for a model without a photo", () => {
    for (const id of MODEL_IDS) {
      const parsed = uploadFieldsSchema.safeParse({ productId, modelId: id });
      expect(parsed.success).toBe(AVAILABLE_MODEL_IDS.includes(id));
      expect(requestModelViewSchema.safeParse({ productId, modelId: id }).success).toBe(true);
    }
    expect(requestModelViewSchema.safeParse({ productId, modelId: "none" }).success).toBe(false);
  });
});
