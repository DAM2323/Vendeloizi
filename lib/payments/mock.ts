import "server-only";
import type { PaymentProvider } from "./types";

/** A simulation: the order page itself approves or rejects. No money, no network. */
export const mockProvider: PaymentProvider = {
  id: "mock",
  ready: async () => true,
  supports: () => true,
  createCheckout: async ({ returnUrl }) => ({ url: returnUrl }),
  getPayment: async () => null,
  findPayments: async () => [],
  refund: async () => undefined,
};
