// lib/shared/result.ts
export const ERROR_MESSAGES = {
  VALIDATION: "Please check the highlighted fields.",
  UNAUTHENTICATED: "Please log in to continue.",
  FORBIDDEN: "You can't do that from here.",
  NOT_FOUND: "We couldn't find that.",
  INVALID_CREDENTIALS: "Wrong email or password.",
  EMAIL_TAKEN: "That email already has an account. Try logging in.",
  AUTH_RATE_LIMITED: "Too many attempts. Wait a minute and try again.",
  STORE_REQUIRED: "Create your store first.",
  STORE_EXISTS: "You already have a store.",
  SLUG_TAKEN: "That store link is taken. Try another one.",
  FILE_TOO_LARGE: "That photo is too heavy. Try another one.",
  UNSUPPORTED_FILE: "Use a JPEG, PNG or WebP photo.",
  INVALID_IMAGE: "We couldn't read that photo. Try another one.",
  PRODUCT_INCOMPLETE: "Add a name, category, price and at least one size to publish.",
  OUT_OF_STOCK: "No units left in that size.",
  UNIT_RESERVED: "Someone is paying for that unit right now. Try again in a few minutes.",
  ONLINE_SALE: "Online sales can't be undone here.",
  PAYMENTS_UNAVAILABLE: "Online payment isn't available right now.",
  PAYMENT_PROVIDER_FAILED: "We couldn't start the payment. Try again.",
  ORDERS_BUSY: "Too many payments in progress. Try again in a few minutes.",
  ORDER_CLOSED: "That payment is closed. Start again from the store.",
  JOB_NOT_RETRYABLE: "This step can't be retried.",
  AI_LIMIT_REACHED: "Your store used all its AI previews for today. You can still publish with your photo.",
  AI_NOT_CONFIGURED: "This AI step isn't available right now. You can publish with your photo.",
  AI_CREDITS_EXHAUSTED: "AI previews are paused for now. You can publish with your photo.",
  AI_UNAVAILABLE: "The AI service isn't responding. Try again or publish with your photo.",
  AI_TIMEOUT: "This is taking too long. Try again or publish with your photo.",
  AI_PROVIDER_FAILED: "The AI couldn't finish this image. Try again or publish with your photo.",
  AI_GARMENT_REJECTED: "The AI can't use this photo. Publish with your photo or take a new one.",
  AI_RESULT_EXPIRED: "This preview expired before we could save it. Try again.",
  AI_STORE_FAILED: "We couldn't save the AI image. Try again.",
  AI_INVALID_OUTPUT: "The AI answer wasn't usable. Fill in the details yourself.",
  DEMO_LOCKED: "The shared demo keeps this as it is. Create a free account to try it.",
  DEMO_UNAVAILABLE: "The demo isn't available right now. You can create a free account.",
  INTERNAL: "Something went wrong. Please try again.",
} as const;

export type ErrorCode = keyof typeof ERROR_MESSAGES;
export type AiErrorCode = Extract<ErrorCode, `AI_${string}`>;

export type AppError = {
  code: ErrorCode;
  message: string;
  fields?: Record<string, string>; // zod path joined with "." -> message
};
export type Result<T> = { ok: true; data: T } | { ok: false; error: AppError };

export const ok = <T>(data: T): Result<T> => ({ ok: true, data });
export const err = (code: ErrorCode, fields?: Record<string, string>): Result<never> => ({
  ok: false,
  error: { code, message: ERROR_MESSAGES[code], ...(fields ? { fields } : {}) },
});
