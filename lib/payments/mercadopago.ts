import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { CheckoutInput, PaymentProvider, ProviderPayment } from "./types";

const API = "https://api.mercadopago.com";
const TIMEOUT_MS = 8_000;
const VERIFIED_MS = 10 * 60_000;
const UNVERIFIED_MS = 60_000;

// Errors carry the status only: responses may hold payer data.
export class MercadoPagoError extends Error {
  name = "MercadoPagoError";
  constructor(path: string, readonly status: number) {
    super(`Mercado Pago answered ${status} on ${path.split("?")[0]}`);
  }
}

const paymentSchema = z.object({
  id: z.union([z.number(), z.string()]),
  status: z.string(),
  transaction_amount: z.number(),
  currency_id: z.string(),
  external_reference: z.string().nullish(),
  date_created: z.string().nullish(),
});

function toPayment(raw: z.infer<typeof paymentSchema>): ProviderPayment {
  const status =
    raw.status === "approved" ? "approved"
    : raw.status === "rejected" || raw.status === "cancelled" ? "rejected"
    : raw.status === "refunded" ? "refunded"
    : "other";
  return {
    id: String(raw.id),
    status,
    amount: raw.transaction_amount,
    currency: raw.currency_id,
    externalReference: raw.external_reference ?? "",
    createdAt: raw.date_created ?? "",
  };
}

// Keyed by a hash so the token is never held a second time.
const verified = new Map<string, { ok: boolean; until: number }>();
export const forgetVerifiedAccounts = () => verified.clear();

export function mercadoPagoProvider(token: string): PaymentProvider {
  async function call(path: string, init: { method?: string; body?: unknown; idempotencyKey?: string } = {}) {
    const response = await fetch(`${API}${path}`, {
      method: init.method ?? "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(init.idempotencyKey ? { "X-Idempotency-Key": init.idempotencyKey } : {}),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (!response.ok) throw new MercadoPagoError(path, response.status);
    return (await response.json()) as unknown;
  }

  // Test and production tokens look alike, so the account itself must say it is a test user.
  async function ready(): Promise<boolean> {
    const key = createHash("sha256").update(token).digest("hex");
    const known = verified.get(key);
    if (known && known.until > Date.now()) return known.ok;
    let ok = false;
    let reason = "the account is not a test user";
    try {
      const me = z.object({ tags: z.array(z.string()) }).safeParse(await call("/users/me"));
      ok = me.success && me.data.tags.includes("test_user");
    } catch (error) {
      reason = error instanceof MercadoPagoError ? error.message : "the account could not be checked";
    }
    if (!ok) console.warn(`[payments] Mercado Pago is off: ${reason}.`);
    verified.set(key, { ok, until: Date.now() + (ok ? VERIFIED_MS : UNVERIFIED_MS) });
    return ok;
  }

  async function getPayment(paymentId: string): Promise<ProviderPayment | null> {
    if (!/^\d{1,30}$/.test(paymentId)) return null;
    try {
      return toPayment(paymentSchema.parse(await call(`/v1/payments/${paymentId}`)));
    } catch (error) {
      if (error instanceof MercadoPagoError && error.status === 404) return null;
      throw error;
    }
  }

  return {
    id: "mercadopago",
    ready,
    supports: (currency) => currency === "PEN", // Mercado Pago Peru
    getPayment,
    async findPayments(orderId) {
      const query = new URLSearchParams({ external_reference: orderId, sort: "date_created", criteria: "asc" });
      const found = z.object({ results: z.array(z.unknown()) }).parse(await call(`/v1/payments/search?${query}`));
      return found.results.flatMap((result) => {
        const parsed = paymentSchema.safeParse(result);
        return parsed.success ? [toPayment(parsed.data)] : [];
      });
    },
    async createCheckout(input: CheckoutInput) {
      // Return and notification URLs must be HTTPS; a local server goes without them.
      const secure = input.returnUrl.startsWith("https://");
      const origin = new URL(input.returnUrl).origin;
      const body = {
        items: [{ id: input.orderId, title: input.title, quantity: 1, unit_price: input.amount, currency_id: input.currency }],
        external_reference: input.orderId,
        binary_mode: true,
        expires: true,
        expiration_date_to: new Date(input.expiresAt).toISOString().replace("Z", "+00:00"),
        ...(secure
          ? {
              back_urls: { success: input.returnUrl, pending: input.returnUrl, failure: input.returnUrl },
              auto_return: "approved",
              notification_url: `${origin}/api/payments/webhook?source_news=webhooks`,
            }
          : {}),
      };
      const preference = z
        .object({ init_point: z.url({ protocol: /^https$/ }) })
        .parse(await call("/checkout/preferences", { method: "POST", body, idempotencyKey: input.orderId }));
      return { url: preference.init_point };
    },
    async refund(paymentId) {
      if (!/^\d{1,30}$/.test(paymentId)) throw new MercadoPagoError("/v1/payments/refunds", 400);
      try {
        await call(`/v1/payments/${paymentId}/refunds`, {
          method: "POST",
          body: {},
          idempotencyKey: `refund-${paymentId}`,
        });
      } catch (error) {
        // An earlier call may have gone through although its answer was lost.
        const payment = await getPayment(paymentId).catch(() => null);
        if (payment?.status !== "refunded") throw error;
      }
    },
  };
}
