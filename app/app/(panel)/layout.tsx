import type { ReactNode } from "react";
import { PanelFrame } from "@/components/panel/panel-frame";
import { logOut } from "@/lib/server/actions/auth";
import { requireStore } from "../require-store";

export default async function PanelLayout({ children }: { children: ReactNode }) {
  const { store } = await requireStore();
  return (
    <PanelFrame store={store} logOut={logOut}>
      {children}
    </PanelFrame>
  );
}
