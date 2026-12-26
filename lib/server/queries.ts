import "server-only";
import {
  AVAILABLE_MODEL_IDS, DEFAULT_MODEL_ID, LIST_LIMIT, type Category, type Currency,
} from "@/lib/shared/constants";
import { compareSizes } from "@/lib/shared/format";
import { err, ok, type AiErrorCode, type Result } from "@/lib/shared/result";
import { inventoryFilterSchema, salesPeriodSchema, slugSchema, uuidSchema, type InventoryFilter } from "@/lib/shared/schemas";
import type {
  AiJobStatus, AiProgress, Dashboard, ModelViews, OrderView, PaymentOffer, Product, PublicCatalog, PublicProduct,
  Sale, SalesPage, SalesPeriod, Store,
} from "@/lib/shared/types";
import { paymentProvider } from "@/lib/payments";
import { isRetryable, readProgress } from "./ai/progress";
import { currentSeller, ownStore } from "./auth";
import { aiLimits } from "./env";
import { dbError, guard } from "./errors";
import { isDemoSlug, readOrder } from "./orders";
import { PRODUCT_SELECT, sortImages, toProduct, type ProductRow } from "./products";
import { createAdminClient, createAnonClient } from "./supabase";

export async function getSession(): Promise<{ userId: string; email: string; store: Store | null } | null> {
  const seller = await currentSeller();
  if (!seller) return null;
  return { userId: seller.userId, email: seller.email, store: await ownStore(seller) };
}

export async function listProducts(
  filter: InventoryFilter,
): Promise<Result<{ products: Product[]; truncated: boolean }>> {
  return guard("listProducts", async () => {
    const seller = await currentSeller();
    if (!seller) return err("UNAUTHENTICATED");
    const store = await ownStore(seller);
    if (!store) return err("STORE_REQUIRED");

    const { q, category, status } = inventoryFilterSchema.parse(filter ?? {});
    let query = seller.db
      .from("products")
      .select(PRODUCT_SELECT)
      .eq("store_id", store.id)
      .order("created_at", { ascending: false })
      .limit(LIST_LIMIT + 1);
    // PostgREST reads "*" as a wildcard too, and it cannot be escaped.
    if (q) query = query.ilike("name", `%${q.replace(/[\\%_]/g, "\\$&").replaceAll("*", "_")}%`);
    if (category) query = query.eq("category", category);
    if (status) query = query.eq("status", status);

    const { data, error } = await query;
    if (error) return dbError("listProducts", error);
    const rows = data as unknown as ProductRow[];
    return ok({ products: rows.slice(0, LIST_LIMIT).map(toProduct), truncated: rows.length > LIST_LIMIT });
  });
}

export async function getProduct(productId: string): Promise<Result<Product>> {
  return guard("getProduct", async () => {
    const seller = await currentSeller();
    if (!seller) return err("UNAUTHENTICATED");
    if (!uuidSchema.safeParse(productId).success) return err("NOT_FOUND");
    const { data, error } = await seller.db.from("products").select(PRODUCT_SELECT).eq("id", productId).maybeSingle();
    if (error) return dbError("getProduct", error);
    return data ? ok(toProduct(data as unknown as ProductRow)) : err("NOT_FOUND");
  });
}

export async function getAiProgress(productId: string): Promise<Result<AiProgress>> {
  return guard("getAiProgress", async () => {
    const seller = await currentSeller();
    if (!seller) return err("UNAUTHENTICATED");
    if (!uuidSchema.safeParse(productId).success) return err("NOT_FOUND");
    const progress = await readProgress(seller.db, productId);
    return progress ? ok(progress) : err("NOT_FOUND");
  });
}

export async function getModelViews(productId: string): Promise<Result<ModelViews>> {
  return guard("getModelViews", async () => {
    const seller = await currentSeller();
    if (!seller) return err("UNAUTHENTICATED");
    if (!uuidSchema.safeParse(productId).success) return err("NOT_FOUND");
    // One read with the seller's client: row level security proves ownership.
    const { data, error } = await seller.db
      .from("products")
      .select(
        "store_id, status, ai_jobs(id, step, attempt, status, input, is_mock, error_code), product_images(id, kind, model_id, is_mock)",
      )
      .eq("id", productId)
      .maybeSingle();
    if (error) return dbError("getModelViews", error);
    if (!data) return err("NOT_FOUND");

    const left = await createAdminClient().rpc("ai_quota_left", {
      p_store_id: data.store_id,
      p_step: "on_model",
      p_limits: aiLimits({ demo: seller.isDemo }),
    });
    if (left.error) return dbError("getModelViews", left.error);

    const modelOf = (job: (typeof data.ai_jobs)[number]) =>
      (job.input as { modelId?: string }).modelId ?? DEFAULT_MODEL_ID;
    const jobs = [...data.ai_jobs].sort((a, b) => b.attempt - a.attempt);
    const main = jobs.find((j) => j.step === "on_model");
    const mainId = main && modelOf(main) !== "none" ? modelOf(main) : null;
    // The demo never touches a garment that is already out of draft.
    const locked = seller.isDemo && data.status !== "draft";

    return ok({
      views: AVAILABLE_MODEL_IDS.map((modelId) => {
        const view = jobs.find((j) => j.step === "model_view" && modelOf(j) === modelId);
        // An extra view asked for because the main preview failed takes its place in the list.
        const isMain = modelId === mainId && !view;
        const job = isMain ? main : view;
        const image = data.product_images.find((i) =>
          isMain ? i.kind === "on_model" : i.kind === "model_view" && i.model_id === modelId,
        );
        const failed = job?.status === "failed";
        const canRequest = !locked && (isMain ? failed && !image : !job);
        return {
          modelId,
          status: (job?.status ?? "none") as "none" | AiJobStatus,
          jobId: job?.id ?? null,
          imageId: image?.id ?? null,
          isMock: image?.is_mock ?? job?.is_mock ?? false,
          errorCode: failed ? (job.error_code as AiErrorCode) : null,
          canRetry: failed && !(locked && !isMain) && isRetryable(job.error_code),
          isMain,
          canRequest,
        };
      }),
      leftToday: left.data,
    });
  });
}

const toSale = (sale: Sale): Sale => ({ ...sale, soldAt: new Date(sale.soldAt).toISOString() });

type DashboardRow = Omit<Dashboard, "recentProducts"> & { recentProducts: ProductRow[] };

export async function getDashboard(): Promise<Result<Dashboard>> {
  return guard("getDashboard", async () => {
    const seller = await currentSeller();
    if (!seller) return err("UNAUTHENTICATED");
    const { data, error } = await seller.db.rpc("get_dashboard");
    if (error) return dbError("getDashboard", error);
    if (!data) return err("STORE_REQUIRED");
    const row = data as unknown as DashboardRow;
    // Newest garment first, as the database sends them; sizes of one garment in size order.
    const order = row.low.items.map((i) => i.productId);
    const items = [...row.low.items].sort(
      (a, b) => order.indexOf(a.productId) - order.indexOf(b.productId) || compareSizes(a.size, b.size),
    );
    return ok({
      ...row,
      low: { ...row.low, items },
      recentSales: row.recentSales.map(toSale),
      recentProducts: row.recentProducts.map(toProduct),
    });
  });
}

export async function listSales(period: SalesPeriod): Promise<Result<SalesPage>> {
  return guard("listSales", async () => {
    const seller = await currentSeller();
    if (!seller) return err("UNAUTHENTICATED");
    const parsed = salesPeriodSchema.parse(period);
    const { data, error } = await seller.db.rpc("list_sales", { p_period: parsed });
    if (error) return dbError("listSales", error);
    if (!data) return err("STORE_REQUIRED");
    const page = data as unknown as Pick<SalesPage, "total" | "sales">;
    return ok({
      period: parsed,
      total: page.total,
      sales: page.sales.map(toSale),
      truncated: page.total.units > page.sales.length,
    });
  });
}

type CatalogRow = {
  store: { name: string; slug: string; whatsapp: string; currency: Currency };
  products: (Omit<PublicProduct, "category" | "images"> & {
    category: Category;
    images: PublicProduct["images"];
  })[];
};

export async function getPublicCatalog(slug: string): Promise<Result<PublicCatalog>> {
  return guard("getPublicCatalog", async () => {
    const parsed = slugSchema.safeParse(slug);
    if (!parsed.success) return err("NOT_FOUND");
    const { data, error } = await createAnonClient().rpc("get_public_catalog", { p_slug: parsed.data });
    if (error) return dbError("getPublicCatalog", error);
    if (!data) return err("NOT_FOUND");
    const catalog = data as unknown as CatalogRow;
    return ok({
      store: catalog.store,
      products: catalog.products.map((p) => ({
        ...p,
        price: Number(p.price),
        sizes: [...p.sizes].sort((a, b) => compareSizes(a.size, b.size)),
        images: sortImages(p.images),
      })),
    });
  });
}

const NO_PAYMENTS: PaymentOffer = { offered: false, isSimulation: false };

/** Whether the public catalogue of this store shows "Pay online". Only the demo store ever does. */
export async function getPaymentOffer(slug: string): Promise<Result<PaymentOffer>> {
  return guard("getPaymentOffer", async () => {
    const parsed = slugSchema.safeParse(slug);
    const provider = paymentProvider();
    if (!parsed.success || !provider || !isDemoSlug(parsed.data)) return ok(NO_PAYMENTS);
    const { data, error } = await createAnonClient().rpc("get_public_catalog", { p_slug: parsed.data });
    if (error) return dbError("getPaymentOffer", error);
    const currency = (data as unknown as CatalogRow | null)?.store.currency;
    if (!currency || !provider.supports(currency) || !(await provider.ready())) return ok(NO_PAYMENTS);
    return ok({ offered: true, isSimulation: provider.id === "mock" });
  });
}

/**
 * The order page, for anonymous buyers. paymentId is the provider's return parameter, used only as a hint.
 * Confirms the payment with the provider if the notification has not arrived yet.
 */
export async function getOrder(slug: string, orderId: string, paymentId?: string): Promise<Result<OrderView>> {
  return guard("getOrder", async () => {
    const hint = paymentId && /^\d{1,30}$/.test(paymentId) ? paymentId : undefined;
    const order = await readOrder(slug, orderId, hint);
    return order ? ok(order) : err("NOT_FOUND");
  });
}
