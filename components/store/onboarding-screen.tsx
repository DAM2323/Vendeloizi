"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { CURRENCIES, CURRENCY_CODES, DEFAULT_CURRENCY, type Currency } from "@/lib/shared/constants";
import type { AppError, Result } from "@/lib/shared/result";
import { createStoreSchema, type CreateStoreInput } from "@/lib/shared/schemas";
import type { Store } from "@/lib/shared/types";
import { check, focusFirstError, needsLogin, run } from "@/components/ui/client";
import { Field, FormError } from "@/components/ui/field";

/** "Moda Ñusta, 2" becomes "moda-nusta-2". */
function slugify(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 40)
    .replace(/^-+|-+$/g, "");
}

export function OnboardingScreen({
  createStore,
  initial,
  initialError,
  initialPending,
}: {
  createStore: (input: CreateStoreInput) => Promise<Result<Store>>;
  initial?: { name: string; slug: string; whatsapp: string };
  initialError?: AppError;
  initialPending?: boolean;
}) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [name, setName] = useState(initial?.name ?? "");
  const [typedSlug, setTypedSlug] = useState<string | null>(initial?.slug ?? null);
  const [whatsapp, setWhatsapp] = useState(initial?.whatsapp ?? "");
  const [currency, setCurrency] = useState<Currency>(DEFAULT_CURRENCY);
  const [pending, setPending] = useState(initialPending ?? false);
  const [error, setError] = useState<AppError | null>(initialError ?? null);
  const slug = typedSlug ?? slugify(name);

  function fail(next: AppError) {
    if (next.code === "STORE_EXISTS") return router.replace("/app");
    if (needsLogin(next)) return router.replace("/login");
    setError(next);
    setPending(false);
    focusFirstError(form.current);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    const input = { name, slug, whatsapp, currency };
    const valid = check(createStoreSchema, input);
    if (!valid.ok) return fail(valid.error);
    setPending(true);
    setError(null);
    const result = await run(() => createStore(input));
    if (!result.ok) return fail(result.error);
    router.replace("/app");
  }

  return (
    <div className="min-h-dvh">
      <div className="on-blue px-4 pt-6 pb-7">
        <div className="mx-auto max-w-md">
          <h1>
            <span className="sign cut inline-block -rotate-1 px-5 pt-3 pb-4 text-4xl">Name your store</span>
          </h1>
          <p className="mt-4 text-lg">This is what your customers will see.</p>
        </div>
      </div>
      <main className="mx-auto max-w-md px-4 py-7">
        <form ref={form} noValidate onSubmit={onSubmit} className="flex flex-col gap-5">
          <Field id="name" label="Store name" error={error?.fields?.name}>
            {(control) => (
              <input
                {...control}
                className="input"
                autoComplete="organization"
                maxLength={60}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            )}
          </Field>
          <Field
            id="slug"
            label="Store link"
            hint="The address you share. You cannot change it later."
            error={error?.fields?.slug}
          >
            {(control) => (
              <div className="flex items-center gap-2">
                <span className="font-bold" aria-hidden="true">
                  /s/
                </span>
                <input
                  {...control}
                  className="input"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  maxLength={40}
                  value={slug}
                  onChange={(event) => setTypedSlug(event.target.value.toLowerCase().replace(/\s+/g, "-"))}
                />
              </div>
            )}
          </Field>
          <Field
            id="whatsapp"
            label="WhatsApp number"
            hint="Orders arrive here. Outside Peru, start with + and your country code."
            error={error?.fields?.whatsapp}
          >
            {(control) => (
              <input
                {...control}
                className="input"
                type="tel"
                autoComplete="tel"
                placeholder="987 654 321"
                value={whatsapp}
                onChange={(event) => setWhatsapp(event.target.value)}
              />
            )}
          </Field>
          <Field id="currency" label="Currency" error={error?.fields?.currency}>
            {(control) => (
              <select
                {...control}
                className="input"
                value={currency}
                onChange={(event) => setCurrency(event.target.value as Currency)}
              >
                {CURRENCY_CODES.map((code) => (
                  <option key={code} value={code}>
                    {CURRENCIES[code].label} ({CURRENCIES[code].symbol})
                  </option>
                ))}
              </select>
            )}
          </Field>
          <FormError message={error && !error.fields ? error.message : null} />
          <button type="submit" className="btn w-full" aria-disabled={pending}>
            {pending ? "Creating store..." : "Create my store"}
          </button>
        </form>
      </main>
    </div>
  );
}
