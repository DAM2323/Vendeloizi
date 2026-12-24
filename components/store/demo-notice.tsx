"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import type { Result } from "@/lib/shared/result";
import { run } from "@/components/ui/client";
import { FormError } from "@/components/ui/field";

/** Tells visitors of the shared demo what is different, with the way out to a store of their own. */
export function DemoNotice({ logOut, children }: { logOut: () => Promise<Result<null>>; children: ReactNode }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function leave() {
    if (pending) return;
    setPending(true);
    setError(null);
    const result = await run(logOut);
    if (result.ok) return router.replace("/signup");
    setPending(false);
    setError(result.error.message);
  }

  return (
    <section aria-label="Shared demo" className="cut px-5 pt-4 pb-2">
      <p>
        <strong>Shared demo.</strong> {children}
      </p>
      <button type="button" className="btn-text" aria-disabled={pending} onClick={leave}>
        {pending ? "Leaving the demo..." : "Create my own store"}
      </button>
      <FormError message={error} />
    </section>
  );
}
