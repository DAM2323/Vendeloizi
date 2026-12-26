import "server-only";
import { mercadoPagoProvider } from "./mercadopago";
import { mockProvider } from "./mock";
import type { PaymentProvider } from "./types";

export type { PaymentProvider, PaymentProviderId, ProviderPayment } from "./types";

/** null when payments are off: "off", unknown, or no token. With a token, unset means Mercado Pago in test mode. */
export function paymentProvider(): PaymentProvider | null {
  const name = process.env.PAYMENTS_PROVIDER?.trim().toLowerCase() || "mercadopago";
  if (name === "mock") return mockProvider;
  if (name === "mercadopago") {
    const token = process.env.MERCADOPAGO_ACCESS_TOKEN?.trim();
    return token ? mercadoPagoProvider(token) : null;
  }
  return null;
}
