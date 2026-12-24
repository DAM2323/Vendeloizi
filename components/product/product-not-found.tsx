"use client";

import Link from "next/link";
import { useT } from "@/components/ui/i18n";
import { MessageScreen } from "@/components/ui/message-screen";

export function ProductNotFound() {
  const t = useT();
  return (
    <MessageScreen
      title={t.notFound.garmentTitle}
      action={
        <Link href="/app/garments" className="btn">
          {t.loadError.inventory}
        </Link>
      }
    >
      <p>{t.notFound.garmentText}</p>
    </MessageScreen>
  );
}
