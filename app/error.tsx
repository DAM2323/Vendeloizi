"use client";

import Link from "next/link";
import { MessageScreen } from "@/components/ui/message-screen";

export default function RootError({ reset }: { reset: () => void }) {
  return (
    <MessageScreen
      title="This page did not load"
      action={
        <>
          <button type="button" className="btn" onClick={reset}>
            Try again
          </button>
          <Link href="/" className="btn-text">
            Go to the start page
          </Link>
        </>
      }
    >
      <p>Check your signal and try again.</p>
    </MessageScreen>
  );
}
