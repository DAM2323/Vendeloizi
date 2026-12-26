import "server-only";
import { headers } from "next/headers";
import { paymentProvider, type PaymentProvider, type ProviderPayment } from "@/lib/payments";
import { validSignature } from "@/lib/payments/signature";
import type { Currency, OrderStatus } from "@/lib/shared/constants";
import { uuidSchema } from "@/lib/shared/schemas";
import type { OrderView } from "@/lib/shared/types";
import type { Database } from "./database.types";
import { demoStoreSlug } from "./env";
import { logError } from "./log";
import { createAdminClient, type Db } from "./supabase";

// Every function here uses the service key for an anonymous buyer:
// nothing is read or written before the order is known to belong to the demo store.

export type OrderRow = Database["public"]["Tables"]["orders"]["Row"] & {
  stores: { name: string; slug: string; whatsapp: string };
};

// How long after its creation an order is still looked up at the provider when someone reads it.
const LOOKUP_MS = 24 * 60 * 60_000;

export const isDemoSlug = (slug: string) => slug === demoStoreSlug();

export async function demoOrder(admin: Db, orderId: string): Promise<OrderRow | null> {
  const { data, error } = await admin
    .from("orders")
    .select("*, stores(name, slug, whatsapp)")
    .eq("id", orderId)
    .maybeSingle();
  if (error) throw error;
  return data && isDemoSlug(data.stores.slug) ? (data as OrderRow) : null;
}

async function markRefunded(admin: Db, orderId: string, paymentId: string): Promise<void> {
  const { error } = await admin.rpc("mark_order_refunded", { p_order_id: orderId, p_payment_id: paymentId });
  if (error) throw error;
}

/** Records an approved payment. Without stock the money goes back; throws if the refund fails. */
export async function settlePayment(admin: Db, provider: PaymentProvider, order: OrderRow, paymentId: string) {
  const { data, error } = await admin.rpc("confirm_order", {
    p_order_id: order.id,
    p_provider: order.provider,
    p_payment_id: paymentId,
  });
  if (error) throw error;
  if (data === "refund") {
    await provider.refund(paymentId);
    await markRefunded(admin, order.id, paymentId);
  }
}

export async function rejectOrder(admin: Db, order: OrderRow): Promise<void> {
  const { error } = await admin.rpc("reject_order", { p_order_id: order.id, p_provider: order.provider });
  if (error) throw error;
}

/** Order, currency and amount must match what the database holds. */
const belongsTo = (payment: ProviderPayment, order: OrderRow) =>
  payment.externalReference === order.id &&
  payment.currency === order.currency &&
  Math.round(payment.amount * 100) === Math.round(Number(order.price) * 100);

async function applyPayment(admin: Db, provider: PaymentProvider, order: OrderRow, payment: ProviderPayment) {
  if (!belongsTo(payment, order)) {
    logError("payments", new Error(`A payment does not match order ${order.id}`));
    return;
  }
  if (payment.status === "approved") await settlePayment(admin, provider, order, payment.id);
  else if (payment.status === "rejected") await rejectOrder(admin, order);
  else if (payment.status === "refunded") await markRefunded(admin, order.id, payment.id);
}

/** Asks the provider what happened, in case the notification is late or never comes. */
async function syncOrder(admin: Db, order: OrderRow, hint?: string): Promise<void> {
  const provider = paymentProvider();
  if (!provider || provider.id !== order.provider) return;
  const settled = order.status === "paid" || order.status === "refunded";
  if (settled || (!order.refund_due && Date.now() - Date.parse(order.created_at) > LOOKUP_MS)) return;
  if (!(await provider.ready())) return;

  if (order.refund_due && order.provider_payment_id) {
    await settlePayment(admin, provider, order, order.provider_payment_id);
    return;
  }
  const found = await provider.findPayments(order.id);
  if (hint && !found.some((p) => p.id === hint)) {
    const hinted = await provider.getPayment(hint);
    if (hinted?.externalReference === order.id) found.push(hinted);
  }
  const approved = found.filter((p) => p.status === "approved");
  // A declined attempt only counts while no other attempt was approved.
  const relevant = approved.length
    ? approved
    : found.filter((p) => p.status === "rejected" && belongsTo(p, order)).slice(-1);
  for (const payment of relevant) await applyPayment(admin, provider, order, payment);
}

async function toView(admin: Db, order: OrderRow): Promise<OrderView> {
  const image = order.product_id
    ? await admin
        .from("product_images")
        .select("id, products!inner(status)")
        .eq("product_id", order.product_id)
        .eq("kind", "original")
        .eq("products.status", "published")
        .maybeSingle()
    : null;
  if (image?.error) throw image.error;
  const late = order.status === "pending" && Date.parse(order.expires_at) <= Date.now();
  const status = late ? "expired" : (order.status as OrderStatus);
  return {
    id: order.id,
    status,
    refundPending: order.refund_due,
    isSimulation: order.provider === "mock",
    productName: order.name,
    size: order.size,
    price: Number(order.price),
    currency: order.currency as Currency,
    imageId: image?.data?.id ?? null,
    store: { name: order.stores.name, slug: order.stores.slug, whatsapp: order.stores.whatsapp },
    checkoutUrl: status === "pending" ? order.checkout_url : null,
    expiresAt: new Date(order.expires_at).toISOString(),
    paidAt: order.paid_at ? new Date(order.paid_at).toISOString() : null,
  };
}

/** null: no such order in this store. A provider failure still returns what the database knows. */
export async function readOrder(slug: string, orderId: string, paymentId?: string): Promise<OrderView | null> {
  if (!isDemoSlug(slug) || !uuidSchema.safeParse(orderId).success) return null;
  const admin = createAdminClient();
  let order = await demoOrder(admin, orderId);
  if (!order) return null;
  try {
    await syncOrder(admin, order, paymentId);
  } catch (error) {
    logError("syncOrder", error);
  }
  order = await demoOrder(admin, orderId);
  return order ? toView(admin, order) : null;
}

/** Public origin of this app, for the provider to come back to. */
export async function publicOrigin(): Promise<string> {
  const configured = process.env.APP_URL?.trim();
  if (configured) return new URL(configured).origin;
  const production = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (production) return new URL(`https://${production}`).origin;
  const list = await headers();
  const host = list.get("x-forwarded-host") ?? list.get("host") ?? "localhost:3000";
  const proto = list.get("x-forwarded-proto") ?? "http";
  return new URL(`${proto}://${host}`).origin;
}

/**
 * Handles a Mercado Pago notification and returns the HTTP status to answer with.
 * The body is never read: the signed query names the payment and the API describes it.
 */
export async function handleNotification(request: Request): Promise<{ status: number; slug?: string }> {
  const provider = paymentProvider();
  if (provider?.id !== "mercadopago") return { status: 404 };
  const query = new URL(request.url).searchParams;
  const dataId = query.get("data.id");
  const secret = process.env.MERCADOPAGO_WEBHOOK_SECRET?.trim() ?? "";
  if (!validSignature({
    signature: request.headers.get("x-signature"),
    requestId: request.headers.get("x-request-id"),
    dataId,
    secret,
  })) {
    return { status: 401 };
  }
  const type = query.get("type");
  if (!dataId || (type && type !== "payment")) return { status: 200 };

  try {
    // 503: Mercado Pago sends the notification again later.
    if (!(await provider.ready())) return { status: 503 };
    const payment = await provider.getPayment(dataId);
    if (!payment || !uuidSchema.safeParse(payment.externalReference).success) return { status: 200 };
    const admin = createAdminClient();
    const order = await demoOrder(admin, payment.externalReference);
    if (!order || order.provider !== provider.id) return { status: 200 };
    await applyPayment(admin, provider, order, payment);
    return { status: 200, slug: order.stores.slug };
  } catch (error) {
    logError("paymentWebhook", error);
    return { status: 500 };
  }
}
