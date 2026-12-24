import { SettingsScreen } from "@/components/store/settings-screen";
import { titled } from "@/lib/server/i18n";
import { logOut } from "@/lib/server/actions/auth";
import { updateStore } from "@/lib/server/actions/store";
import { requireStore } from "../../require-store";

export const generateMetadata = titled("settings");

export default async function Page() {
  const { store, isDemo } = await requireStore();
  return <SettingsScreen store={store} isDemo={isDemo} updateStore={updateStore} logOut={logOut} />;
}
