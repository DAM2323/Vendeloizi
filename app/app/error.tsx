"use client";

import Link from "next/link";
import { MessageScreen } from "@/components/ui/message-screen";

export default function AppError({ reset }: { reset: () => void }) {
  return (
    <MessageScreen
      title="This page did not load"
      action={
        <>
          <button type="button" className="btn" onClick={reset}>
            Try again
          </button>
          <Link href="/app" className="btn-text">
            Go to my garments
          </Link>
        </>
      }
    >
      <p>Check your signal and try again. What you already saved is safe.</p>
    </MessageScreen>
  );
}
