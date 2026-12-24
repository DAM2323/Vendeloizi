import type { UPLOAD_MODEL_CHOICES } from "@/lib/shared/constants";
import type { Result } from "@/lib/shared/result";
import { OFFLINE_MESSAGE } from "@/components/ui/client";

export type ModelChoice = (typeof UPLOAD_MODEL_CHOICES)[number];
export type UploadPhoto = (
  input: { photo: Blob; productId: string; modelId: ModelChoice },
  onProgress: (fraction: number) => void,
) => Promise<Result<{ productId: string }>>;

const TIMEOUT_MS = 90_000;

/** XMLHttpRequest because fetch cannot report upload progress, which matters on a weak signal. */
export const uploadPhoto: UploadPhoto = ({ photo, productId, modelId }, onProgress) =>
  new Promise((resolve) => {
    const failed = (message: string) => resolve({ ok: false, error: { code: "INTERNAL", message } });
    const body = new FormData();
    body.set("productId", productId);
    body.set("modelId", modelId);
    body.set("file", photo, "photo.jpg");
    const request = new XMLHttpRequest();
    request.open("POST", "/api/products");
    request.timeout = TIMEOUT_MS;
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    request.onload = () => {
      try {
        const result = JSON.parse(request.responseText) as Result<{ productId: string }>;
        if (typeof result.ok !== "boolean") throw new Error("unexpected response");
        resolve(result);
      } catch {
        failed("The photo did not upload. Try again.");
      }
    };
    request.onerror = () => failed(OFFLINE_MESSAGE);
    request.ontimeout = () => failed("The upload took too long. Check your signal and try again.");
    request.send(body);
  });
