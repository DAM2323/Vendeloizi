"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import type { AppError, Result } from "@/lib/shared/result";
import { updateStoreSchema, type UpdateStoreInput } from "@/lib/shared/schemas";
import type { Store } from "@/lib/shared/types";
import { WIDTH } from "@/components/panel/panel-frame";
import { PanelTitle } from "@/components/panel/parts";
import { markShared, useShare } from "@/components/panel/use-share";
import { check, focusFirstError, needsLogin, run } from "@/components/ui/client";
import { Field, FormError } from "@/components/ui/field";
import { useT } from "@/components/ui/i18n";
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
  const sharing = useShare(store);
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
      markShared(store.id);
      setCopyNote("copied");
    } catch {
      link.current?.select();
      setCopyNote("blocked");
    }
  }

  return (
    <main className={`${WIDTH} flex flex-1 flex-col gap-6 pt-4 pb-10 lg:gap-8 lg:pt-7`}>
      <PanelTitle>{t.titles.settings}</PanelTitle>
      <div className="grid gap-x-12 gap-y-9 xl:grid-cols-[1.3fr_1fr]">
        <section aria-labelledby="link-title" className="cut flex min-w-0 flex-col justify-center px-5 py-6 lg:px-8 lg:py-8 xl:px-14">
          <h2 id="link-title" className="sign text-[1.6875rem] lg:text-5xl xl:text-7xl">
            {t.myStore.linkTitle}
          </h2>
          <p className="mt-1 mb-4 lg:text-lg xl:mt-3 xl:mb-8 xl:text-2xl">{t.myStore.linkText}</p>
          <label htmlFor="store-link" className="label">
            {t.store.link}
          </label>
          <div className="flex gap-2">
            <input
              ref={link}
              id="store-link"
              className="input min-w-0 border-coal bg-chalk text-coal"
              readOnly
              value={`/s/${store.slug}`}
            />
            <button
              type="button"
              className="btn min-h-[3.25rem] bg-chalk text-coal shadow-[inset_0_0_0_2px_var(--color-coal)]"
              onClick={copy}
            >
              {t.store.copy}
            </button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-1">
            <button type="button" className="btn bg-coal px-8 text-chalk" onClick={sharing.share}>
              {t.myStore.share}
            </button>
            <Link href={`/s/${store.slug}`} className="btn-text">
              {t.nav.asCustomer}
            </Link>
          </div>
          <p role="status" className="mt-2 font-bold [overflow-wrap:anywhere] empty:hidden">
            {copyNote === "copied" ? t.common.linkCopied : copyNote ? t.store.copyBlocked : sharing.note}
          </p>
        </section>

        <div className="flex min-w-0 flex-col gap-7">
          {isDemo ? (
            <>
              <DemoNotice logOut={logOut}>{t.demo.settings}</DemoNotice>
              <FormError error={error} />
            </>
          ) : (
            <form ref={form} noValidate onSubmit={onSubmit} className="flex flex-col gap-5">
              <h2 className="sign text-[1.6875rem]">{t.myStore.details}</h2>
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

          <div className="border-t-2 border-ink pt-3">
            <section className="flex items-center justify-between">
              <h2 className="font-bold">{t.prefs.title}</h2>
              <Prefs />
            </section>
            <div className="mt-3 flex flex-wrap justify-between gap-x-6 border-t-2 border-ink pt-3">
              <Link href="/privacy" className="btn-text">
                {t.myStore.data}
              </Link>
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
          </div>
        </div>
      </div>
    </main>
  );
}
