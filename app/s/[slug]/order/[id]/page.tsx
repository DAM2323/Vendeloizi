import { notFound } from "next/navigation";
import { OrderScreen } from "@/components/order/order-screen";
import { confirmMockOrder, refreshOrder } from "@/lib/server/actions/orders";
import { titled } from "@/lib/server/i18n";
import { getOrder } from "@/lib/server/queries";

export const dynamic = "force-dynamic";

export const generateMetadata = titled("order", { robots: { index: false, follow: false } });

/** What the payment service adds to the address when it comes back. Only a hint: the server asks the service. */
function paymentIdOf({ payment_id: id }: Record<string, string | string[] | undefined>): string | undefined {
  return typeof id === "string" && /^\d{1,30}$/.test(id) ? id : undefined;
}

const load = async (slug: string, id: string, paymentId?: string) => ({
  result: await getOrder(slug, id, paymentId),
  now: Date.now(),
});

export default async function Page({ params, searchParams }: PageProps<"/s/[slug]/order/[id]">) {
  const [{ slug, id }, query] = await Promise.all([params, searchParams]);
  const paymentId = paymentIdOf(query);
  const { result, now } = await load(slug, id, paymentId);
  if (!result.ok) {
    if (result.error.code === "NOT_FOUND") notFound();
    throw new Error(`Order could not be loaded: ${result.error.code}`);
  }
  return (
    <OrderScreen
      key={id}
      initial={result.data}
      now={now}
      paymentId={paymentId}
      refreshOrder={refreshOrder}
      confirmMockOrder={confirmMockOrder}
    />
  );
}
