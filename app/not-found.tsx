"use client";

import Link from "next/link";
import { useT } from "@/components/ui/i18n";
import { MessageScreen } from "@/components/ui/message-screen";

export default function NotFound() {
  const t = useT();
  return (
    <MessageScreen
      title={t.notFound.title}
      action={
        <Link href="/" className="btn">
          {t.loadError.home}
        </Link>
      }
    >
      <p>{t.notFound.text}</p>
    </MessageScreen>
  );
}
