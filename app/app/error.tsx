"use client";

import Link from "next/link";
import { useT } from "@/components/ui/i18n";
import { MessageScreen } from "@/components/ui/message-screen";

export default function AppError({ reset }: { reset: () => void }) {
  const t = useT();
  return (
    <MessageScreen
      title={t.loadError.title}
      action={
        <>
          <button type="button" className="btn" onClick={reset}>
            {t.common.tryAgain}
          </button>
          <Link href="/app/garments" className="btn-text">
            {t.loadError.inventory}
          </Link>
        </>
      }
    >
      <p>
        {t.loadError.text} {t.loadError.safe}
      </p>
    </MessageScreen>
  );
}
