"use client";

import Link from "next/link";
import { useT } from "@/components/ui/i18n";
import { MessageScreen } from "@/components/ui/message-screen";

export function StoreNotFound() {
  const t = useT();
  return (
    <MessageScreen
      title={t.notFound.storeTitle}
      action={
        <Link href="/" className="btn-text self-start">
          {t.notFound.storeAction}
        </Link>
      }
    >
      <p>{t.notFound.storeText}</p>
    </MessageScreen>
  );
}
