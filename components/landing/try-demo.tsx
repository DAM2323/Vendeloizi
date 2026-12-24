"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { AppError, Result } from "@/lib/shared/result";
import { run } from "@/components/ui/client";
import { FormError } from "@/components/ui/field";
import { useT } from "@/components/ui/i18n";

export type EnterDemo = () => Promise<Result<null>>;

/** Goes in a wrapping flex row: the error takes the line below. A button and not a link: a prefetch or a shared URL must never log anyone in. */
export function TryDemo({ enterDemo }: { enterDemo: EnterDemo }) {
  const t = useT();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<AppError | null>(null);

  async function open() {
    if (pending) return;
    setPending(true);
    setError(null);
    const result = await run(enterDemo);
    if (result.ok) return router.push("/app");
    setPending(false);
    setError(result.error);
  }

  return (
    <>
      <button type="button" className="btn-text min-h-[3.75rem] px-2 whitespace-nowrap 2xl:text-2xl" aria-disabled={pending} onClick={open}>
        {pending ? t.landing.demoOpening : t.landing.demo}
      </button>
      <div className={`basis-full ${error ? "mt-2" : ""}`}>
        <FormError error={error} />
      </div>
    </>
  );
}
