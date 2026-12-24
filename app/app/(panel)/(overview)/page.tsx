import { redirect } from "next/navigation";
import { OverviewError } from "@/components/panel/errors";
import { OverviewScreen } from "@/components/panel/overview-screen";
import { logOut } from "@/lib/server/actions/auth";
import { getDashboard } from "@/lib/server/queries";
import { requireStore } from "../../require-store";
import { stockActions } from "../stock-actions";

export default async function Page() {
  const { store, isDemo } = await requireStore();
  const result = await getDashboard();
  if (!result.ok) {
    if (result.error.code === "UNAUTHENTICATED") redirect("/login");
    return <OverviewError error={result.error} />;
  }
  return (
    <OverviewScreen store={store} isDemo={isDemo} dashboard={result.data} stockActions={stockActions} logOut={logOut} />
  );
}
