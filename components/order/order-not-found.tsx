"use client";

import Link from "next/link";
import { useT } from "@/components/ui/i18n";
import { MessageScreen } from "@/components/ui/message-screen";

export function OrderNotFound() {
  const { order } = useT();
  return (
    <MessageScreen
      title={order.missingTitle}
      action={
        <Link href="/" className="btn-text self-start">
          {order.missingAction}
        </Link>
      }
    >
      <p>{order.missingText}</p>
    </MessageScreen>
  );
}
