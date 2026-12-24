import { redirect } from "next/navigation";
import { SalesError } from "@/components/panel/errors";
import { SalesScreen } from "@/components/panel/sales-screen";
import { logOut } from "@/lib/server/actions/auth";
import { undoSale } from "@/lib/server/actions/sales";
import { titled } from "@/lib/server/i18n";
import { listSales } from "@/lib/server/queries";
import { salesPeriodSchema } from "@/lib/shared/schemas";
import type { SalesPeriod } from "@/lib/shared/types";
import { requireStore } from "../../require-store";

export const generateMetadata = titled("sales");

const load = async (period: SalesPeriod) => ({ result: await listSales(period), now: Date.now() });

export default async function Page({ searchParams }: PageProps<"/app/sales">) {
  const { store, isDemo } = await requireStore();
  const { result, now } = await load(salesPeriodSchema.parse((await searchParams).period));
  if (!result.ok) {
    if (result.error.code === "UNAUTHENTICATED") redirect("/login");
    return <SalesError error={result.error} />;
  }
  return <SalesScreen store={store} isDemo={isDemo} page={result.data} now={now} undoSale={undoSale} logOut={logOut} />;
}
