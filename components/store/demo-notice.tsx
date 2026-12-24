"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import type { AppError, Result } from "@/lib/shared/result";
import { run } from "@/components/ui/client";
import { FormError } from "@/components/ui/field";
import { useT } from "@/components/ui/i18n";

/** Tells visitors of the shared demo what is different, with the way out to a store of their own. */
export function DemoNotice({ logOut, children }: { logOut: () => Promise<Result<null>>; children: ReactNode }) {
  const t = useT();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<AppError | null>(null);

  async function leave() {
    if (pending) return;
    setPending(true);
    setError(null);
    const result = await run(logOut);
    if (result.ok) return router.replace("/signup");
    setPending(false);
    setError(result.error);
  }

  return (
    <section aria-label={t.demo.label} className="cut px-5 pt-4 pb-2">
      <p>
        <strong>{t.demo.title}</strong> {children}
      </p>
      <button type="button" className="btn-text" aria-disabled={pending} onClick={leave}>
        {pending ? t.demo.leaving : t.demo.leave}
      </button>
      <FormError error={error} />
    </section>
  );
}
