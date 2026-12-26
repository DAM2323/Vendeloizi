import { newId } from "@/components/ui/new-id";

/** What this tab is buying in one store. The same id makes it safe to ask again: one purchase, never two. */
type Attempt = { orderId: string; productId: string; size: string };

const keyOf = (slug: string) => `order:${slug}`;

function read(slug: string): Attempt | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(keyOf(slug)) ?? "null") as Attempt | null;
    return typeof saved?.orderId === "string" && typeof saved.productId === "string" ? saved : null;
  } catch {
    return null; // Storage can be blocked. Buying still works, only without this memory.
  }
}

/** The id of the purchase already started for this garment and size, or a new one. */
export function attemptFor(slug: string, productId: string, size: string): string {
  const saved = read(slug);
  if (saved && saved.productId === productId && saved.size === size) return saved.orderId;
  const orderId = newId();
  try {
    sessionStorage.setItem(keyOf(slug), JSON.stringify({ orderId, productId, size } satisfies Attempt));
  } catch {}
  return orderId;
}

export function forgetAttempt(slug: string) {
  try {
    sessionStorage.removeItem(keyOf(slug));
  } catch {}
}

export const garmentAnchor = (productId: string) => `g-${productId}`;

/** Back to the garment of this order when this tab remembers it, or to the start of the store. */
export function storeHref(slug: string, orderId: string): string {
  const saved = read(slug);
  return `/s/${slug}${saved?.orderId === orderId ? `#${garmentAnchor(saved.productId)}` : ""}`;
}
