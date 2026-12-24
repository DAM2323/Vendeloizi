"use client";

import type { AppError } from "@/lib/shared/result";
import { useT } from "@/components/ui/i18n";
import { PanelError } from "./parts";

type Props = { error: AppError };

export function OverviewError({ error }: Props) {
  const t = useT();
  return <PanelError title={t.loadError.title} text={t.loadError.safe} error={error} />;
}
export function InventoryError({ error }: Props) {
  const t = useT();
  return <PanelError title={t.inventory.errorTitle} text={t.inventory.errorText} error={error} />;
}
export function SalesError({ error }: Props) {
  const t = useT();
  return <PanelError title={t.sales.errorTitle} text={t.loadError.safe} error={error} />;
}
