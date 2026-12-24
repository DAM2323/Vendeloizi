import type { Metadata } from "next";
import { SettingsScreen } from "@/components/store/settings-screen";
import { logOut } from "@/lib/server/actions/auth";
import { updateStore } from "@/lib/server/actions/store";
import { requireStore } from "../require-store";

export const metadata: Metadata = { title: "Store settings" };

export default async function Page() {
  return <SettingsScreen store={await requireStore()} updateStore={updateStore} logOut={logOut} />;
}
