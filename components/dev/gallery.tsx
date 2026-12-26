"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { MODEL_IDS } from "@/lib/shared/constants";
import { MESSAGES } from "@/lib/shared/messages";
import type { AiProgress, ModelViews, Product } from "@/lib/shared/types";
import { ProcessingScreen } from "@/components/ai/processing-screen";
import { AuthScreen } from "@/components/auth/auth-screen";
import { CaptureScreen, type CaptureState } from "@/components/capture/capture-screen";
import { CatalogScreen } from "@/components/catalog/catalog-screen";
import { StoreNotFound } from "@/components/catalog/store-not-found";
import { InventoryScreen } from "@/components/inventory/inventory-screen";
import { LandingScreen } from "@/components/landing/landing-screen";
import type { StockActions } from "@/components/inventory/use-stock";
import { OrderNotFound } from "@/components/order/order-not-found";
import { OrderScreen } from "@/components/order/order-screen";
import { InventoryError, OverviewError, SalesError } from "@/components/panel/errors";
import { OverviewScreen } from "@/components/panel/overview-screen";
import { PanelFrame } from "@/components/panel/panel-frame";
import { PanelLoading } from "@/components/panel/parts";
import { SalesScreen } from "@/components/panel/sales-screen";
import { DetailScreen } from "@/components/product/detail-screen";
import { ProductNotFound } from "@/components/product/product-not-found";
import { ReviewScreen } from "@/components/product/review-screen";
import { SettingsScreen } from "@/components/store/settings-screen";
import { OnboardingScreen } from "@/components/store/onboarding-screen";
import { ModelSourceContext } from "@/components/ui/model-picker";
import { ImageSourceContext } from "@/components/ui/product-image";
import * as f from "./fixtures";

type Quantity = { id: string; quantity: number };

/** Behaves like the server: slow, counts down and refuses to go below zero. */
function fakeStock(variants: Quantity[], fail = false): StockActions {
  const stock = new Map(variants.map((v) => [v.id, v.quantity]));
  const sold = new Map<string, string>();
  const move = async (variantId: string, delta: number) => {
    await new Promise((resolve) => setTimeout(resolve, 400));
    const quantity = (stock.get(variantId) ?? 0) + delta;
    if (fail || quantity < 0) return f.reject("OUT_OF_STOCK")();
    stock.set(variantId, quantity);
    return { ok: true as const, data: { quantity } };
  };
  return {
    sellUnit: ({ saleId, variantId }) => {
      sold.set(saleId, variantId);
      return move(variantId, -1);
    },
    undoSale: ({ saleId }) => move(sold.get(saleId) ?? "", 1),
    adjustStock: ({ variantId, delta }) => move(variantId, delta),
  };
}
const variantsOf = (products: Product[]) => products.flatMap((product) => product.variants);

const panel = (path: string, screen: ReactNode) => (
  <PanelFrame store={f.store} logOut={f.reject("INTERNAL")} path={path}>
    {screen}
  </PanelFrame>
);
const overview = (change: Partial<Parameters<typeof OverviewScreen>[0]> = {}) => {
  const dashboard = change.dashboard ?? f.dashboard;
  const low = dashboard.low.items.map((item) => ({ id: item.variantId, quantity: item.quantity }));
  return panel(
    "/app",
    <OverviewScreen
      store={f.store}
      dashboard={dashboard}
      stockActions={fakeStock(low)}
      logOut={f.reject("INTERNAL")}
      {...change}
    />,
  );
};
const sales = (change: Partial<Parameters<typeof SalesScreen>[0]> = {}) =>
  panel(
    "/app/sales",
    <SalesScreen
      store={f.store}
      page={f.salesPage}
      now={f.NOW}
      undoSale={f.reject("INTERNAL")}
      logOut={f.reject("INTERNAL")}
      {...change}
    />,
  );
const inventory = (change: Partial<Parameters<typeof InventoryScreen>[0]> = {}) => panel("/app/garments",
  <InventoryScreen
    store={f.store}
    products={f.products}
    truncated={false}
    filter={{}}
    stockActions={fakeStock(variantsOf(change.products ?? f.products))}
    setProductStatus={f.reject("INTERNAL")}
    deleteProduct={f.reject("INTERNAL")}
    logOut={f.reject("INTERNAL")}
    {...change}
  />,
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
const detail = (product: Product, change: Partial<Parameters<typeof DetailScreen>[0]> = {}) => panel("/app/products/d1",
  <DetailScreen
    product={product}
    progress={f.allDone}
    modelViews={null}
    requestModelView={f.reject("AI_LIMIT_REACHED")}
    store={f.store}
    saveProduct={f.reject("INTERNAL")}
    setProductStatus={f.reject("INTERNAL")}
    stockActions={fakeStock(product.variants)}
    deleteProduct={f.never}
    logOut={f.reject("INTERNAL")}
    retry={f.never}
    advance={f.neverAdvance}
    {...change}
  />,
);
const order = (change: Parameters<typeof f.order>[0]) => (
  <OrderScreen initial={f.order(change)} now={f.NOW} refreshOrder={f.never} confirmMockOrder={f.reject("INTERNAL")} />
);
function LiveOrder() {
  return (
    <OrderScreen
      initial={f.order()}
      now={f.NOW}
      refreshOrder={f.never}
      confirmMockOrder={async ({ outcome }) => {
        await new Promise((resolve) => setTimeout(resolve, 600));
        return { ok: true, data: f.order({ status: outcome === "approve" ? "paid" : "rejected", checkoutUrl: null }) };
      }}
    />
  );
}
/** Answers like the server: accepts a request, works for a while and then has the preview. */
function LiveModels({ start, showOnModel }: { start: ModelViews; showOnModel: boolean }) {
  const [views, setViews] = useState(start);
  const set = (modelId: string, change: Partial<ModelViews["views"][number]>, spend = 0) =>
    setViews((now) => ({
      leftToday: now.leftToday - spend,
      views: now.views.map((view) => (view.modelId === modelId ? { ...view, ...change } : view)),
    }));
  return detail(f.product("d1", { showOnModel }), {
    modelViews: views,
    requestModelView: async ({ modelId }) => {
      await new Promise((resolve) => setTimeout(resolve, 400));
      set(modelId, { status: "running", jobId: `job-${modelId}`, canRequest: false }, 1);
      setTimeout(() => set(modelId, f.viewDone(modelId)), 2500);
      return { ok: true, data: { jobId: `job-${modelId}` } };
    },
  });
}
const settings = (change: Partial<Parameters<typeof SettingsScreen>[0]> = {}) => panel("/app/settings",
  <SettingsScreen
    store={f.store}
    updateStore={async (input) => ({ ok: true, data: { ...f.store, ...input } })}
    logOut={f.reject("INTERNAL")}
    {...change}
  />,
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
  overview: () => overview(),
  "overview-demo": () => overview({ isDemo: true }),
  "overview-new-store": () => overview({ dashboard: f.newStore }),
  "overview-draft-only": () =>
    overview({
      dashboard: { ...f.newStore, recentProducts: [f.draft], steps: { hasGarment: true, hasPublished: false } },
    }),
  "overview-share-step": () =>
    overview({
      store: { ...f.store, id: "gallery-not-shared" },
      dashboard: {
        ...f.newStore,
        stock: { units: 10, garments: 1 },
        recentProducts: [f.product("p1")],
        steps: { hasGarment: true, hasPublished: true },
      },
    }),
  "overview-sales-of-deleted": () => overview({ dashboard: { ...f.newStore, recentSales: [f.sales[2]] } }),
  "overview-loading": () => panel("/app", <PanelLoading />),
  "overview-error": () => panel("/app", <OverviewError error={f.appError("INTERNAL")} />),
  sales: () => sales(),
  "sales-demo": () => sales({ isDemo: true }),
  "sales-truncated": () => sales({ page: { ...f.salesPage, truncated: true, period: "30d" } }),
  "sales-empty": () =>
    sales({ page: { period: "today", total: { units: 0, amount: 0 }, sales: [], truncated: false } }),
  "sales-undo": () => sales({ initialUndo: f.sales[0], undoSale: f.never }),
  "sales-undo-deleted": () => sales({ initialUndo: f.sales[2] }),
  "sales-error": () => panel("/app/sales", <SalesError error={f.appError("INTERNAL")} />),
  inventory: () => inventory(),
  "inventory-out-of-stock": () => inventory({ stockActions: fakeStock(variantsOf(f.products), true) }),
  "inventory-demo": () => inventory({ isDemo: true }),
  "inventory-loading": () => panel("/app/garments", <PanelLoading />),
  "inventory-empty": () => inventory({ products: [] }),
  "inventory-no-results": () => inventory({ products: [], filter: { q: "coat", category: "jacket" } }),
  "inventory-error": () => panel("/app/garments", <InventoryError error={f.appError("INTERNAL")} />),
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
  "capture-models-6": () => <CaptureScreen upload={f.never} models={MODEL_IDS} />,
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
  "detail-models-2": () => <LiveModels start={f.modelViews(2)} showOnModel />,
  "detail-models-6": () => (
    <LiveModels
      start={f.modelViews(6, { menswear: f.viewDone("menswear"), woman_senior: f.viewDone("woman_senior") })}
      showOnModel
    />
  ),
  "detail-models-off": () => (
    <LiveModels start={f.modelViews(6, { menswear: f.viewDone("menswear") })} showOnModel={false} />
  ),
  "detail-models-making": () =>
    detail(f.product("d1", { showOnModel: true }), {
      modelViews: f.modelViews(6, {
        menswear: f.viewDone("menswear"),
        woman_curvy: { status: "waiting", jobId: "job-woman_curvy", canRequest: false },
      }),
    }),
  "detail-models-failed": () =>
    detail(f.product("d1", { showOnModel: true }), {
      modelViews: f.modelViews(6, {
        menswear: f.viewFailed("AI_PROVIDER_FAILED", true),
        woman_curvy: f.viewFailed("AI_GARMENT_REJECTED", false),
      }),
    }),
  "detail-models-main-failed": () =>
    detail(f.product("d1", { showOnModel: true }), {
      progress: f.progress([f.job("on_model", "failed", "AI_LIMIT_REACHED")]),
      modelViews: f.modelViews(2, {
        womenswear: { status: "failed", jobId: "job-on_model", imageId: null, errorCode: "AI_LIMIT_REACHED", canRequest: true },
      }),
    }),
  "detail-models-none-left": () => detail(f.product("d1", { showOnModel: true }), { modelViews: f.modelViews(6, {}, 0) }),
  "detail-models-mock": () =>
    detail(f.product("d1", { showOnModel: true }), {
      progress: f.allMock,
      modelViews: f.modelViews(2, { menswear: { ...f.viewDone("menswear"), isMock: true } }),
    }),
  "detail-models-demo": () =>
    detail(f.product("d1", { showOnModel: true }), {
      isDemo: true,
      modelViews: f.modelViews(6, { menswear: f.viewDone("menswear") }),
    }),
  "detail-not-found": () => panel("/app/products/d1", <ProductNotFound />),
  catalog: () => <CatalogScreen catalog={f.catalog} />,
  "catalog-models-2": () => <CatalogScreen catalog={f.modelCatalog(2)} initialModel="menswear" />,
  "catalog-models-2-any": () => <CatalogScreen catalog={f.modelCatalog(2)} />,
  "catalog-models-6": () => <CatalogScreen catalog={f.modelCatalog(6)} initialModel="woman_curvy" />,
  "catalog-models-6-last": () => <CatalogScreen catalog={f.modelCatalog(6)} initialModel="woman_deep" />,
  "catalog-empty": () => <CatalogScreen catalog={{ store: f.store, products: [] }} />,
  "catalog-no-results": () => <CatalogScreen catalog={f.catalog} initialCategory="skirt" />,
  "catalog-pay": () => <CatalogScreen catalog={f.catalog} createOrder={f.reject("UNIT_RESERVED")} />,
  "catalog-pay-models": () => (
    <CatalogScreen catalog={f.modelCatalog(6)} initialModel="woman_senior" createOrder={f.reject("PAYMENT_PROVIDER_FAILED")} />
  ),
  "catalog-pay-working": () => <CatalogScreen catalog={f.catalog} createOrder={f.never} />,
  "order-simulated": () => <LiveOrder />,
  "order-pending": () => order({ isSimulation: false }),
  "order-last-minute": () => order({ isSimulation: false, expiresAt: new Date(f.NOW + 45_000).toISOString() }),
  "order-time-up": () => order({ expiresAt: new Date(f.NOW).toISOString() }),
  "order-paid": () => order({ status: "paid", checkoutUrl: null }),
  "order-paid-long": () =>
    order({
      status: "paid",
      productName: "Dotted midi dress with a very long name",
      size: "ONE SIZE",
      price: 12345.5,
      imageId: null,
    }),
  "order-rejected": () => order({ status: "rejected", checkoutUrl: null }),
  "order-expired": () => order({ status: "expired", checkoutUrl: null }),
  "order-refunding": () => order({ status: "expired", refundPending: true, checkoutUrl: null }),
  "order-refunded": () => order({ status: "refunded", checkoutUrl: null }),
  "order-not-found": () => <OrderNotFound />,
  "catalog-not-found": () => <StoreNotFound />,
};

export function Gallery({ screen }: { screen: string | null }) {
  const render = screen && Object.hasOwn(SCREENS, screen) ? SCREENS[screen] : null;
  if (render) {
    return (
      <ImageSourceContext value={f.drawingUrl}>
        <ModelSourceContext value={f.modelDrawing}>{render()}</ModelSourceContext>
      </ImageSourceContext>
    );
  }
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
