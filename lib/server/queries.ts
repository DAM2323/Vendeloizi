import "server-only";
import { LIST_LIMIT, type Category, type Currency } from "@/lib/shared/constants";
import { compareSizes } from "@/lib/shared/format";
import { err, ok, type Result } from "@/lib/shared/result";
import { inventoryFilterSchema, salesPeriodSchema, slugSchema, uuidSchema, type InventoryFilter } from "@/lib/shared/schemas";
import type {
  AiProgress, Dashboard, ImageKind, Product, PublicCatalog, PublicProduct, Sale, SalesPage, SalesPeriod, Store,
} from "@/lib/shared/types";
import { readProgress } from "./ai/progress";
import { currentSeller, ownStore } from "./auth";
import { dbError, guard } from "./errors";
import { KIND_ORDER, PRODUCT_SELECT, toProduct, type ProductRow } from "./products";
import { createAnonClient } from "./supabase";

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
    images: (PublicProduct["images"][number] & { kind: ImageKind })[];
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
        images: [...p.images].sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind)),
      })),
    });
  });
}
