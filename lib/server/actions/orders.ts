"use server";
import { revalidatePath } from "next/cache";
import { paymentProvider } from "@/lib/payments";
import type { Currency } from "@/lib/shared/constants";
import { err, ok, type Result } from "@/lib/shared/result";
import {
  createOrderSchema,
  mockPaymentSchema,
  orderRefSchema,
  type CreateOrderInput,
  type MockPaymentInput,
  type OrderRefInput,
} from "@/lib/shared/schemas";
import type { CreatedOrder, OrderView } from "@/lib/shared/types";
import { dbError, guard, validationError } from "../errors";
import { logError } from "../log";
import { demoOrder, isDemoSlug, publicOrigin, readOrder, rejectOrder, settlePayment } from "../orders";
import { createAdminClient } from "../supabase";

// Buyers are anonymous: no sign-in, and no personal data is asked for, stored or logged.

function refresh(slug: string) {
  revalidatePath("/app", "layout");
  revalidatePath(`/s/${slug}`, "layout");
}

/** Holds one unit for 15 minutes and returns where to pay. Send the buyer to checkoutUrl. */
export async function createOrder(input: CreateOrderInput): Promise<Result<CreatedOrder>> {
  return guard("createOrder", async () => {
    const parsed = createOrderSchema.safeParse(input);
    if (!parsed.success) return validationError(parsed.error);
    const { orderId, slug, productId, size } = parsed.data;
    const provider = paymentProvider();
    if (!provider || !isDemoSlug(slug) || !(await provider.ready())) return err("PAYMENTS_UNAVAILABLE");

    const admin = createAdminClient();
    const store = await admin.from("stores").select("currency").eq("slug", slug).maybeSingle();
    if (store.error) return dbError("createOrder", store.error);
    if (!store.data) return err("NOT_FOUND");
    if (!provider.supports(store.data.currency as Currency)) return err("PAYMENTS_UNAVAILABLE");

    const { data, error } = await admin.rpc("create_order", {
      p_order_id: orderId,
      p_slug: slug,
      p_product_id: productId,
      p_size: size,
      p_provider: provider.id,
    });
    if (error) return dbError("createOrder", error);
    const { order, created } = data as unknown as {
      order: { name: string; size: string; price: number; currency: Currency; status: string; expires_at: string; checkout_url: string | null };
      created: boolean;
    };
    const expiresAt = new Date(order.expires_at).toISOString();
    if (order.status !== "pending" || Date.parse(expiresAt) <= Date.now()) return err("ORDER_CLOSED");
    if (order.checkout_url) return ok({ orderId, checkoutUrl: order.checkout_url, expiresAt });

    const path = `/s/${slug}/order/${orderId}`;
    let checkoutUrl: string;
    try {
      ({ url: checkoutUrl } = await provider.createCheckout({
        orderId,
        title: `${order.name} (size ${order.size})`,
        amount: Number(order.price),
        currency: order.currency,
        expiresAt,
        returnUrl: provider.id === "mock" ? path : `${await publicOrigin()}${path}`,
      }));
    } catch (error) {
      logError("createCheckout", error);
      // Nobody got a link, so the unit is freed at once. A parallel retry that did get one keeps it.
      if (created) {
        const freed = await admin
          .from("orders")
          .update({ expires_at: new Date().toISOString() })
          .eq("id", orderId)
          .eq("status", "pending")
          .is("checkout_url", null);
        if (freed.error) logError("createOrder", freed.error);
      }
      return err("PAYMENT_PROVIDER_FAILED");
    }
    const saved = await admin.from("orders").update({ checkout_url: checkoutUrl }).eq("id", orderId);
    if (saved.error) return dbError("createOrder", saved.error);
    refresh(slug);
    return ok({ orderId, checkoutUrl, expiresAt });
  });
}

/** For the order page to poll while it waits. Asks the provider, so the notification may be late. */
export async function refreshOrder(input: OrderRefInput): Promise<Result<OrderView>> {
  return guard("refreshOrder", async () => {
    const parsed = orderRefSchema.safeParse(input);
    if (!parsed.success) return validationError(parsed.error);
    const { slug, orderId, paymentId } = parsed.data;
    const order = await readOrder(slug, orderId, paymentId);
    if (!order) return err("NOT_FOUND");
    if (order.status !== "pending") refresh(slug);
    return ok(order);
  });
}

/** The simulated payment screen. Only works with the mock provider, on orders the mock created. */
export async function confirmMockOrder(input: MockPaymentInput): Promise<Result<OrderView>> {
  return guard("confirmMockOrder", async () => {
    const parsed = mockPaymentSchema.safeParse(input);
    if (!parsed.success) return validationError(parsed.error);
    const { slug, orderId, outcome } = parsed.data;
    const provider = paymentProvider();
    if (provider?.id !== "mock" || !isDemoSlug(slug)) return err("PAYMENTS_UNAVAILABLE");

    const admin = createAdminClient();
    const order = await demoOrder(admin, orderId);
    if (!order || order.stores.slug !== slug || order.provider !== "mock") return err("NOT_FOUND");
    if (outcome === "approve") await settlePayment(admin, provider, order, `mock-${order.id}`);
    else await rejectOrder(admin, order);

    refresh(slug);
    const view = await readOrder(slug, orderId);
    return view ? ok(view) : err("NOT_FOUND");
  });
}
