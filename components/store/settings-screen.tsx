"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import type { AppError, Result } from "@/lib/shared/result";
import { updateStoreSchema, type UpdateStoreInput } from "@/lib/shared/schemas";
import type { Store } from "@/lib/shared/types";
import { check, focusFirstError, needsLogin, run } from "@/components/ui/client";
import { Field, FormError } from "@/components/ui/field";
import { useT } from "@/components/ui/i18n";
import { PageHeader } from "@/components/ui/page-header";
import { Prefs } from "@/components/ui/prefs";
import { DemoNotice } from "./demo-notice";

export function SettingsScreen({
  store,
  isDemo = false,
  updateStore,
  logOut,
  initialError,
  initialPending,
}: {
  store: Store;
  isDemo?: boolean;
  updateStore: (input: UpdateStoreInput) => Promise<Result<Store>>;
  logOut: () => Promise<Result<null>>;
  initialError?: AppError;
  initialPending?: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const link = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(store.name);
  const [whatsapp, setWhatsapp] = useState(`+${store.whatsapp}`);
  const [pending, setPending] = useState(initialPending ?? false);
  const [saved, setSaved] = useState(false);
  const [copyNote, setCopyNote] = useState<"copied" | "blocked" | null>(null);
  const [error, setError] = useState<AppError | null>(initialError ?? null);

  function fail(next: AppError) {
    if (needsLogin(next)) return router.replace("/login");
    setError(next);
    setPending(false);
    focusFirstError(form.current);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setSaved(false);
    const input = { name, whatsapp };
    const valid = check(updateStoreSchema, input);
    if (!valid.ok) return fail(valid.error);
    setPending(true);
    setError(null);
    const result = await run(() => updateStore(input));
    if (!result.ok) return fail(result.error);
    setName(result.data.name);
    setWhatsapp(`+${result.data.whatsapp}`);
    setPending(false);
    setSaved(true);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/s/${store.slug}`);
      setCopyNote("copied");
    } catch {
      link.current?.select();
      setCopyNote("blocked");
    }
  }

  return (
    <div className="mx-auto max-w-md">
      <PageHeader title={t.titles.settings} backHref="/app" />
      <main className="flex flex-col gap-8 px-4 pt-3 pb-10">
        {isDemo ? (
          <>
            <DemoNotice logOut={logOut}>{t.demo.settings}</DemoNotice>
            <FormError error={error} />
          </>
        ) : (
          <form ref={form} noValidate onSubmit={onSubmit} className="flex flex-col gap-5">
            <Field id="name" label={t.store.name} error={error?.fields?.name}>
              {(control) => (
                <input
                  {...control}
                  className="input"
                  autoComplete="organization"
                  maxLength={60}
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value);
                    setSaved(false);
                  }}
                />
              )}
            </Field>
            <Field
              id="whatsapp"
              label={t.store.whatsapp}
              hint={t.store.whatsappChange}
              error={error?.fields?.whatsapp}
            >
              {(control) => (
                <input
                  {...control}
                  className="input"
                  type="tel"
                  autoComplete="tel"
                  value={whatsapp}
                  onChange={(event) => {
                    setWhatsapp(event.target.value);
                    setSaved(false);
                  }}
                />
              )}
            </Field>
            <FormError error={error?.fields ? null : error} />
            <button type="submit" className="btn w-full" aria-disabled={pending}>
              {pending ? t.common.saving : t.common.save}
            </button>
            <p role="status" className="font-bold empty:hidden">
              {saved ? t.common.saved : ""}
            </p>
          </form>
        )}

        <div className="border-t-2 border-ink pt-5">
          <label htmlFor="store-link" className="label">
            {t.store.link}
          </label>
          <div className="flex gap-2">
            <input ref={link} id="store-link" className="input min-w-0 bg-ground" readOnly value={`/s/${store.slug}`} />
            <button type="button" className="btn btn-line min-h-[3.25rem]" onClick={copy}>
              {t.store.copy}
            </button>
          </div>
          <p role="status" className="mt-1 empty:hidden">
            {copyNote === "copied" ? t.common.linkCopied : copyNote ? t.store.copyBlocked : ""}
          </p>
        </div>

        <section className="flex items-center justify-between border-t-2 border-ink pt-3">
          <h2 className="font-bold">{t.prefs.title}</h2>
          <Prefs />
        </section>

        <div className="border-t-2 border-ink pt-3">
          <button
            type="button"
            className="btn-text"
            onClick={async () => {
              const result = await run(logOut);
              if (result.ok) router.replace("/login");
              else fail(result.error);
            }}
          >
            {t.common.logOut}
          </button>
        </div>
      </main>
    </div>
  );
}
