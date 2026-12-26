"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { AVAILABLE_MODEL_IDS, DEFAULT_MODEL_ID, type ModelId } from "@/lib/shared/constants";
import { errorText } from "@/lib/shared/i18n";
import { MODEL_NAMES } from "@/lib/shared/i18n/models";
import type { AppError } from "@/lib/shared/result";
import { useT } from "@/components/ui/i18n";
import { CameraIcon, GalleryIcon } from "@/components/ui/icons";
import { ModelOption, ModelThumb } from "@/components/ui/model-picker";
import { PageHeader } from "@/components/ui/page-header";
import { newId } from "@/components/ui/new-id";
import { PhotoError, preparePhoto, type PhotoProblem } from "./prepare-photo";
import { uploadPhoto, type ModelChoice, type UploadPhoto } from "./upload-photo";

type Photo = { blob: Blob; url: string; productId: string };
export type CaptureState =
  | { step: "idle"; problem?: PhotoProblem }
  | { step: "preparing" }
  | { step: "uploading"; progress: number }
  | { step: "failed"; error: AppError; retry: boolean };

export function CaptureScreen({
  upload = uploadPhoto,
  models = AVAILABLE_MODEL_IDS,
  initialState = { step: "idle" },
  initialPreview = null,
  initialCameraDenied = false,
}: {
  upload?: UploadPhoto;
  models?: readonly ModelId[];
  initialState?: CaptureState;
  initialPreview?: string | null;
  initialCameraDenied?: boolean;
}) {
  const t = useT();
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
    const { code } = result.error;
    if (code === "UNAUTHENTICATED") return router.replace("/login");
    if (code === "STORE_REQUIRED") return router.replace("/onboarding");
    const badPhoto = code === "FILE_TOO_LARGE" || code === "UNSUPPORTED_FILE" || code === "INVALID_IMAGE";
    setState({ step: "failed", error: result.error, retry: !badPhoto });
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
      setState({ step: "idle", problem: error instanceof PhotoError ? error.problem : "unreadable" });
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
      {t.capture.take}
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
      {t.capture.gallery}
    </button>
  );

  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col">
      <PageHeader title={t.titles.capture} backHref="/app/garments" />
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
            <p className="border-l-4 border-danger px-3 py-1 font-bold text-danger">
              {state.problem === "too_heavy" ? t.errors.FILE_TOO_LARGE : t.capture.problems[state.problem]}
            </p>
          ) : null}
          {state.step === "failed" ? (
            <p className="border-l-4 border-danger px-3 py-1 font-bold text-danger">{errorText(t, state.error)}</p>
          ) : null}
        </div>

        {busy || state.step === "failed" ? (
          <div className="flex flex-1 flex-col gap-4">
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt={t.capture.pickedAlt} className="max-h-[52dvh] w-full bg-ground object-contain" />
            ) : (
              <div className="h-[40dvh] bg-ground" />
            )}
            <p role="status" className="sign text-2xl">
              {state.step === "preparing" ? t.capture.preparing : state.step === "uploading" ? t.capture.uploading : ""}
            </p>
            {state.step === "uploading" ? (
              <div
                role="progressbar"
                aria-label={t.capture.upload}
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
                <strong>{t.capture.deniedTitle}</strong> {t.capture.deniedText}
              </p>
            ) : null}
            <div>
              <p>
                <span className="sign cut inline-block -rotate-1 px-4 pt-2 pb-3 text-2xl">{t.capture.tipTitle}</span>
              </p>
              <p className="mt-3">{t.capture.tipText}</p>
            </div>
            <fieldset className="min-w-0">
              <legend className="label">{t.capture.modelTitle}</legend>
              <div className="-mx-4 flex gap-1.5 overflow-x-auto px-3 pt-2 pb-3 [scrollbar-width:none]">
                {models.map((id) => (
                  <ModelOption
                    key={id}
                    group="model"
                    label={MODEL_NAMES[id]}
                    description={t.models[id]}
                    checked={modelId === id}
                    onChange={() => setModelId(id)}
                  >
                    <ModelThumb modelId={id} className="size-full" />
                  </ModelOption>
                ))}
              </div>
              {/* On its own row, so that skipping the AI is always in sight. */}
              <label className="flex min-h-12 items-center gap-3 border-y border-soft/40">
                <input
                  type="radio"
                  name="model"
                  className="size-6 accent-tarp"
                  checked={modelId === "none"}
                  onChange={() => setModelId("none")}
                />
                {t.capture.noModel}
              </label>
              <p className="mt-2 text-base text-soft">{t.capture.modelNote}</p>
              <Link href="/privacy" className="btn-text">
                {t.titles.privacy}
              </Link>
            </fieldset>
          </>
        )}
      </main>

      {busy ? null : (
        <footer className="sticky bottom-0 flex flex-col gap-2 border-t-[3px] border-ink bg-paper px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {state.step === "failed" && state.retry ? (
            <>
              <button type="button" className="btn min-h-[4.75rem] w-full" onClick={send}>
                {t.capture.again}
              </button>
              <button type="button" className="btn btn-line w-full" onClick={() => setState({ step: "idle" })}>
                {t.capture.other}
              </button>
            </>
          ) : cameraDenied ? (
            [galleryButton, cameraButton]
          ) : (
            [cameraButton, galleryButton]
          )}
        </footer>
      )}
    </div>
  );
}
