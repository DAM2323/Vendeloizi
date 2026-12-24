"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { MESSAGES } from "@/lib/shared/messages";
import type { AiProgress, Product } from "@/lib/shared/types";
import { ProcessingScreen } from "@/components/ai/processing-screen";
import { AuthScreen } from "@/components/auth/auth-screen";
import { CaptureScreen, type CaptureState } from "@/components/capture/capture-screen";
import { CatalogScreen } from "@/components/catalog/catalog-screen";
import { StoreNotFound } from "@/components/catalog/store-not-found";
import { InventoryError, InventoryLoading, InventoryScreen } from "@/components/inventory/inventory-screen";
import { LandingScreen } from "@/components/landing/landing-screen";
import type { AdjustStock } from "@/components/inventory/use-stock";
import { DetailScreen } from "@/components/product/detail-screen";
import { ProductNotFound } from "@/components/product/product-not-found";
import { ReviewScreen } from "@/components/product/review-screen";
import { SettingsScreen } from "@/components/store/settings-screen";
import { OnboardingScreen } from "@/components/store/onboarding-screen";
import { ImageSourceContext } from "@/components/ui/product-image";
import * as f from "./fixtures";

/** Behaves like the server: slow, counts down and refuses to go below zero. */
function fakeAdjust(products: Product[], fail = false): AdjustStock {
  const stock = new Map(products.flatMap((p) => p.variants).map((v) => [v.id, v.quantity]));
  return async ({ variantId, delta }) => {
    await new Promise((resolve) => setTimeout(resolve, 400));
    if (fail) return f.reject("OUT_OF_STOCK")();
    const quantity = (stock.get(variantId) ?? 0) + delta;
    if (quantity < 0) return f.reject("OUT_OF_STOCK")();
    stock.set(variantId, quantity);
    return { ok: true, data: { quantity } };
  };
}

const inventory = (change: Partial<Parameters<typeof InventoryScreen>[0]> = {}) => (
  <InventoryScreen
    store={f.store}
    products={f.products}
    truncated={false}
    filter={{}}
    adjustStock={fakeAdjust(change.products ?? f.products)}
    logOut={f.reject("INTERNAL")}
    {...change}
  />
);
const capture = (state: CaptureState, preview: string | null = null, denied = false) => (
  <CaptureScreen upload={f.never} initialState={state} initialPreview={preview} initialCameraDenied={denied} />
);
const processing = (progress: AiProgress, slow = false, suggestions = true) => (
  <ProcessingScreen initial={progress} suggestions={suggestions} retry={f.never} advance={f.neverAdvance} initialSlow={slow} />
);
const review = (
  progress: AiProgress,
  change: Partial<Parameters<typeof ReviewScreen>[0]> = {},
) => (
  <ReviewScreen
    product={f.draft}
    progress={progress}
    suggestions
    currency="PEN"
    saveProduct={f.reject("PRODUCT_INCOMPLETE", { price: "Enter a price.", variants: "Add at least one size." })}
    deleteProduct={f.reject("INTERNAL")}
    retry={f.never}
    advance={f.neverAdvance}
    {...change}
  />
);
const detail = (product: Product, change: Partial<Parameters<typeof DetailScreen>[0]> = {}) => (
  <DetailScreen
    product={product}
    progress={f.allDone}
    store={f.store}
    saveProduct={f.reject("INTERNAL")}
    setProductStatus={f.reject("INTERNAL")}
    adjustStock={fakeAdjust([product])}
    deleteProduct={f.never}
    logOut={f.reject("INTERNAL")}
    retry={f.never}
    advance={f.neverAdvance}
    {...change}
  />
);
const settings = (change: Partial<Parameters<typeof SettingsScreen>[0]> = {}) => (
  <SettingsScreen
    store={f.store}
    updateStore={async (input) => ({ ok: true, data: { ...f.store, ...input } })}
    logOut={f.reject("INTERNAL")}
    {...change}
  />
);
const working = f.progress([f.job("cutout", "running"), f.job("suggest", "running"), f.job("on_model", "queued")], [], false);
const photo = f.drawingUrl("tee-photo");

const SCREENS: Record<string, () => ReactNode> = {
  landing: () => <LandingScreen enterDemo={f.reject("DEMO_UNAVAILABLE")} suggestions={false} />,
  "landing-suggestions": () => <LandingScreen enterDemo={f.reject("DEMO_UNAVAILABLE")} suggestions />,
  "landing-no-demo": () => <LandingScreen enterDemo={null} suggestions={false} />,
  signup: () => <AuthScreen mode="signup" submit={f.reject("EMAIL_TAKEN")} />,
  "signup-field-errors": () => (
    <AuthScreen
      mode="signup"
      submit={f.never}
      initialEmail="rosa@"
      initialError={f.appError("VALIDATION", { email: "Enter a valid email.", password: "Use at least 8 characters." })}
    />
  ),
  "signup-email-taken": () => (
    <AuthScreen mode="signup" submit={f.never} initialEmail="rosa@example.com" initialError={f.appError("EMAIL_TAKEN")} />
  ),
  "signup-loading": () => <AuthScreen mode="signup" submit={f.never} initialEmail="rosa@example.com" initialPending />,
  "signup-check-email": () => <AuthScreen mode="signup" submit={f.never} initialEmail="rosa@example.com" initialSent />,
  login: () => <AuthScreen mode="login" submit={f.reject("INVALID_CREDENTIALS")} />,
  "login-wrong": () => (
    <AuthScreen
      mode="login"
      submit={f.never}
      initialEmail="rosa@example.com"
      initialError={f.appError("INVALID_CREDENTIALS")}
    />
  ),
  "login-loading": () => <AuthScreen mode="login" submit={f.never} initialEmail="rosa@example.com" initialPending />,
  onboarding: () => <OnboardingScreen createStore={f.reject("SLUG_TAKEN", { slug: "That store link is taken. Try another one." })} />,
  "onboarding-errors": () => (
    <OnboardingScreen
      createStore={f.never}
      initial={{ name: "Aurora Modas", slug: "aurora-modas", whatsapp: "123" }}
      initialError={f.appError("SLUG_TAKEN", {
        slug: "That store link is taken. Try another one.",
        whatsapp: "Enter a valid WhatsApp number, for example +51 987 654 321.",
      })}
    />
  ),
  "onboarding-loading": () => (
    <OnboardingScreen
      createStore={f.never}
      initial={{ name: "Aurora Modas", slug: "aurora-modas", whatsapp: "987 654 321" }}
      initialPending
    />
  ),
  inventory: () => inventory(),
  "inventory-out-of-stock": () => inventory({ adjustStock: fakeAdjust(f.products, true) }),
  "inventory-demo": () => inventory({ isDemo: true }),
  "inventory-loading": () => <InventoryLoading />,
  "inventory-empty": () => inventory({ products: [] }),
  "inventory-no-results": () => inventory({ products: [], filter: { q: "coat", category: "jacket" } }),
  "inventory-error": () => <InventoryError store={f.store} error={f.appError("INTERNAL")} />,
  settings: () => settings(),
  "settings-errors": () =>
    settings({
      initialError: f.appError("VALIDATION", {
        name: "Enter your store name.",
        whatsapp: "Enter a valid WhatsApp number, for example +51 987 654 321.",
      }),
    }),
  "settings-saving": () => settings({ initialPending: true }),
  "settings-demo": () => settings({ isDemo: true }),
  capture: () => capture({ step: "idle" }),
  "capture-denied": () => capture({ step: "idle" }, null, true),
  "capture-too-heavy": () => capture({ step: "idle", problem: "too_heavy" }),
  "capture-invalid": () => capture({ step: "idle", problem: "unreadable" }),
  "capture-preparing": () => capture({ step: "preparing" }),
  "capture-uploading": () => capture({ step: "uploading", progress: 0.6 }, photo),
  "capture-failed": () =>
    capture({ step: "failed", error: { code: "INTERNAL", message: MESSAGES.offline }, retry: true }, photo),
  processing: () => processing(working),
  "processing-suggestions-off": () => processing(working, false, false),
  "processing-slow": () =>
    processing(
      f.progress([f.job("cutout", "succeeded"), f.job("suggest", "succeeded"), f.job("on_model", "waiting")]),
      true,
    ),
  "processing-done": () => processing(f.allDone),
  "processing-mock": () => processing(f.allMock),
  "processing-failed": () =>
    processing(
      f.progress([
        f.job("cutout", "failed", "AI_NOT_CONFIGURED"),
        f.job("suggest", "failed", "AI_PROVIDER_FAILED"),
        f.job("on_model", "failed", "AI_GARMENT_REJECTED"),
      ]),
    ),
  "processing-limit": () =>
    processing(
      f.progress([
        f.job("cutout", "failed", "AI_LIMIT_REACHED"),
        f.job("suggest", "succeeded"),
        f.job("on_model", "failed", "AI_LIMIT_REACHED"),
      ]),
    ),
  review: () => review(f.allDone),
  "review-mock": () => review(f.allMock),
  "review-waiting": () => review(working),
  "review-no-suggestion": () =>
    review(
      f.progress(
        [
          f.job("cutout", "failed", "AI_NOT_CONFIGURED"),
          f.job("suggest", "failed", "AI_INVALID_OUTPUT"),
          f.job("on_model", "failed", "AI_PROVIDER_FAILED"),
        ],
        [],
        false,
      ),
    ),
  "review-suggestions-off": () => review(working, { suggestions: false }),
  "review-skipped": () =>
    review(
      f.progress([
        f.job("cutout", "succeeded"),
        f.job("suggest", "succeeded"),
        f.job("on_model", "failed", "AI_NOT_CONFIGURED"),
      ]),
    ),
  "review-delete": () => review(f.allDone, { initialDialog: "delete" }),
  "review-deleting": () => review(f.allDone, { initialDialog: "delete", initialPending: "delete" }),
  "review-saving": () =>
    review(f.allDone, { product: f.product("p7", { status: "draft" }), initialPending: "publish" }),
  detail: () => detail(f.product("d1", { showOnModel: true, sizes: { S: 3, M: 4, L: 1, XL: 0 } })),
  "detail-published": () => detail(f.product("d1"), { justPublished: true }),
  "detail-sold-out": () => detail(f.product("d1", { sizes: { S: 0, M: 0 } })),
  "detail-hidden": () => detail(f.product("d1", { status: "hidden" })),
  "detail-demo": () => detail(f.product("d1", { showOnModel: true }), { isDemo: true }),
  "detail-demo-locked": () =>
    detail(f.product("d1"), { isDemo: true, initialError: f.appError("DEMO_LOCKED") }),
  "detail-delete": () => detail(f.product("d1"), { initialDialog: "delete" }),
  "detail-saving": () => detail(f.product("d1"), { initialPending: true }),
  "detail-error": () => detail(f.product("d1"), { initialError: f.appError("INTERNAL") }),
  "detail-not-found": () => <ProductNotFound />,
  catalog: () => <CatalogScreen catalog={f.catalog} />,
  "catalog-empty": () => <CatalogScreen catalog={{ store: f.store, products: [] }} />,
  "catalog-no-results": () => <CatalogScreen catalog={f.catalog} initialCategory="skirt" />,
  "catalog-not-found": () => <StoreNotFound />,
};

export function Gallery({ screen }: { screen: string | null }) {
  const render = screen && Object.hasOwn(SCREENS, screen) ? SCREENS[screen] : null;
  if (render) return <ImageSourceContext value={f.drawingUrl}>{render()}</ImageSourceContext>;
  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="sign text-3xl">Screens</h1>
      <p className="mt-1">Every screen and state, with made-up data. Open them at 360 px wide.</p>
      <ul className="mt-5 grid gap-x-8 sm:grid-cols-2">
        {Object.keys(SCREENS).map((name) => (
          <li key={name}>
            <Link href={`/dev/screens?s=${name}`} data-screen={name} className="btn-text">
              {name}
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
