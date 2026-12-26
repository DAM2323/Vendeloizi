import "server-only";
import type { Currency } from "@/lib/shared/constants";

export type PaymentProviderId = "mock" | "mercadopago";

export type ProviderPayment = {
  id: string;
  status: "approved" | "rejected" | "refunded" | "other";
  amount: number;
  currency: string;
  externalReference: string; // the order id
  createdAt: string;
};

export type CheckoutInput = {
  orderId: string; // also the idempotency key
  title: string;
  amount: number;
  currency: Currency;
  expiresAt: string;
  returnUrl: string; // path of the order page
};

export interface PaymentProvider {
  id: PaymentProviderId;
  /** false: the provider must not be used, for example the token is not from a test account. */
  ready(): Promise<boolean>;
  supports(currency: Currency): boolean;
  createCheckout(input: CheckoutInput): Promise<{ url: string }>;
  getPayment(paymentId: string): Promise<ProviderPayment | null>;
  findPayments(orderId: string): Promise<ProviderPayment[]>;
  /** Full refund. Safe to call again: the same payment is never refunded twice. */
  refund(paymentId: string): Promise<void>;
}
