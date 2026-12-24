"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { DEFAULT_MODEL_ID, UPLOAD_MODEL_CHOICES } from "@/lib/shared/constants";
import { ERROR_MESSAGES } from "@/lib/shared/result";
import { CameraIcon, GalleryIcon } from "@/components/ui/icons";
import { PageHeader } from "@/components/ui/page-header";
import { newId, PhotoError, preparePhoto, type PhotoProblem } from "./prepare-photo";
import { uploadPhoto, type ModelChoice, type UploadPhoto } from "./upload-photo";

const PROBLEMS: Record<PhotoProblem, string> = {
  too_heavy: ERROR_MESSAGES.FILE_TOO_LARGE,
  unreadable: "We couldn't open that file. Use a JPEG, PNG or WebP photo.",
  heic: "That photo is in HEIC format and this browser can't open it. Take the photo here with the camera, or save it as JPEG first.",
};

const MODEL_LABELS: Record<ModelChoice, string> = {
  womenswear: "Womenswear model",
  menswear: "Menswear model",
  none: "No model preview",
};

type Photo = { blob: Blob; url: string; productId: string };
export type CaptureState =
  | { step: "idle"; problem?: string }
  | { step: "preparing" }
  | { step: "uploading"; progress: number }
  | { step: "failed"; message: string; retry: boolean };

export function CaptureScreen({
  upload = uploadPhoto,
  initialState = { step: "idle" },
  initialPreview = null,
  initialCameraDenied = false,
}: {
  upload?: UploadPhoto;
  initialState?: CaptureState;
  initialPreview?: string | null;
  initialCameraDenied?: boolean;
}) {
  const router = useRouter();
  const [state, setState] = useState<CaptureState>(initialState);
  const [preview, setPreview] = useState<string | null>(initialPreview);
  const [modelId, setModelId] = useState<ModelChoice>(DEFAULT_MODEL_ID);
  const [cameraDenied, setCameraDenied] = useState(initialCameraDenied);
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const photo = useRef<Photo | null>(null);

  useEffect(() => {
    let status: PermissionStatus | undefined;
    const update = () => setCameraDenied(status?.state === "denied");
    // Browsers without this permission name reject: the file input still works there.
    navigator.permissions
      ?.query({ name: "camera" as PermissionName })
      .then((result) => {
        status = result;
        if (result.state === "denied") update();
        result.addEventListener("change", update);
      })
      .catch(() => {});
    return () => {
      status?.removeEventListener("change", update);
      if (photo.current) URL.revokeObjectURL(photo.current.url);
    };
  }, []);

  async function send() {
    const current = photo.current;
    if (!current) return;
    setState({ step: "uploading", progress: 0 });
    const result = await upload({ photo: current.blob, productId: current.productId, modelId }, (progress) =>
      setState({ step: "uploading", progress }),
    );
    if (result.ok) return router.push(`/app/products/${result.data.productId}/processing`);
    const { code, message } = result.error;
    if (code === "UNAUTHENTICATED") return router.replace("/login");
    if (code === "STORE_REQUIRED") return router.replace("/onboarding");
    const badPhoto = code === "FILE_TOO_LARGE" || code === "UNSUPPORTED_FILE" || code === "INVALID_IMAGE";
    setState({ step: "failed", message, retry: !badPhoto });
  }

  async function onPick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ""; // so picking the same file again fires a change
    if (!file) return;
    setState({ step: "preparing" });
    try {
      const blob = await preparePhoto(file);
      if (photo.current) URL.revokeObjectURL(photo.current.url);
      // One id per photo: sending the same photo twice can never create two garments.
      photo.current = { blob, url: URL.createObjectURL(blob), productId: newId() };
      setPreview(photo.current.url);
      await send();
    } catch (error) {
      setPreview(null);
      setState({ step: "idle", problem: PROBLEMS[error instanceof PhotoError ? error.problem : "unreadable"] });
    }
  }

  const busy = state.step === "preparing" || state.step === "uploading";
  const percent = state.step === "uploading" ? Math.round(state.progress * 100) : 0;
  const cameraButton = (
    <button
      key="camera"
      type="button"
      className={`btn w-full ${cameraDenied ? "btn-line" : "min-h-[4.75rem] text-[1.625rem]"}`}
      onClick={() => camera.current?.click()}
    >
      <CameraIcon width={36} height={36} />
      Take a photo
    </button>
  );
  const galleryButton = (
    <button
      key="gallery"
      type="button"
      className={`btn w-full ${cameraDenied ? "min-h-[4.75rem] text-[1.625rem]" : "btn-line"}`}
      onClick={() => gallery.current?.click()}
    >
      <GalleryIcon width={32} height={32} />
      Choose from gallery
    </button>
  );

  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col">
      <PageHeader title="New garment" backHref="/app" />
      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        data-testid="camera-input"
        onChange={onPick}
      />
      <input ref={gallery} type="file" accept="image/*" hidden data-testid="gallery-input" onChange={onPick} />

      <main className="flex flex-1 flex-col gap-5 px-4 pb-4">
        <div role="alert">
          {state.step === "idle" && state.problem ? (
            <p className="border-l-4 border-danger px-3 py-1 font-bold text-danger">{state.problem}</p>
          ) : null}
          {state.step === "failed" ? (
            <p className="border-l-4 border-danger px-3 py-1 font-bold text-danger">{state.message}</p>
          ) : null}
        </div>

        {busy || state.step === "failed" ? (
          <div className="flex flex-1 flex-col gap-4">
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="The photo you picked" className="max-h-[52dvh] w-full bg-ground object-contain" />
            ) : (
              <div className="h-[40dvh] bg-ground" />
            )}
            <p role="status" className="sign text-2xl">
              {state.step === "preparing" ? "Making the photo lighter..." : state.step === "uploading" ? "Uploading your photo..." : ""}
            </p>
            {state.step === "uploading" ? (
              <div
                role="progressbar"
                aria-label="Upload"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent}
                className="h-3 bg-ground"
              >
                <div className="h-full bg-tarp" style={{ width: `${percent}%` }} />
              </div>
            ) : null}
          </div>
        ) : (
          <>
            {cameraDenied ? (
              <p className="border-l-4 border-ink pl-3">
                <strong>The camera is blocked for this site.</strong> Choose a photo from your gallery, or allow the camera
                in your browser settings.
              </p>
            ) : null}
            <div>
              <p>
                <span className="sign cut inline-block -rotate-1 px-4 pt-2 pb-3 text-2xl">Only the garment, no people</span>
              </p>
              <p className="mt-3">
                Lay it flat or put it on a hanger, near a window. Fill the frame and keep the whole garment inside.
              </p>
            </div>
            <fieldset>
              <legend className="label">AI preview on a model</legend>
              <div className="flex flex-col">
                {UPLOAD_MODEL_CHOICES.map((choice) => (
                  <label key={choice} className="flex min-h-12 items-center gap-3 border-t border-soft/40">
                    <input
                      type="radio"
                      name="model"
                      className="size-6 accent-tarp"
                      checked={modelId === choice}
                      onChange={() => setModelId(choice)}
                    />
                    {MODEL_LABELS[choice]}
                  </label>
                ))}
              </div>
              <p className="mt-2 text-base text-soft">
                AI previews are made by Clothsy AI. It keeps your garment photo and the preview for 90 days and uses them to
                train its AI. Choose No model preview to skip it.
              </p>
              <Link href="/privacy" className="btn-text">
                What we do with your data
              </Link>
            </fieldset>
          </>
        )}
      </main>

      {busy ? null : (
        <div className="sticky bottom-0 flex flex-col gap-2 border-t-[3px] border-ink bg-paper px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {state.step === "failed" && state.retry ? (
            <>
              <button type="button" className="btn min-h-[4.75rem] w-full" onClick={send}>
                Upload again
              </button>
              <button type="button" className="btn btn-line w-full" onClick={() => setState({ step: "idle" })}>
                Use another photo
              </button>
            </>
          ) : cameraDenied ? (
            [galleryButton, cameraButton]
          ) : (
            [cameraButton, galleryButton]
          )}
        </div>
      )}
    </div>
  );
}
