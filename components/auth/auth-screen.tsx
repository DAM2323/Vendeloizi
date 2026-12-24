"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import type { AppError, Result } from "@/lib/shared/result";
import { loginSchema, signUpSchema, type LoginInput, type SignUpInput } from "@/lib/shared/schemas";
import { check, focusFirstError, run } from "@/components/ui/client";
import { Field, FormError } from "@/components/ui/field";
import { useT } from "@/components/ui/i18n";
import { Logo } from "@/components/ui/logo";
import { Prefs } from "@/components/ui/prefs";

type Props = {
  initialError?: AppError;
  initialEmail?: string;
  initialPending?: boolean;
  initialSent?: boolean;
} & (
  | { mode: "login"; submit: (input: LoginInput) => Promise<Result<{ hasStore: boolean }>> }
  | { mode: "signup"; submit: (input: SignUpInput) => Promise<Result<{ needsEmailConfirmation: boolean }>> }
);

export function AuthScreen(props: Props) {
  const t = useT();
  const { mode } = props;
  const signup = mode === "signup";
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [email, setEmail] = useState(props.initialEmail ?? "");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [pending, setPending] = useState(props.initialPending ?? false);
  const [sent, setSent] = useState(props.initialSent ?? false);
  const [error, setError] = useState<AppError | null>(props.initialError ?? null);

  function fail(next: AppError) {
    setError(next);
    setPending(false);
    focusFirstError(form.current);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    const valid = check(signup ? signUpSchema : loginSchema, { email, password });
    if (!valid.ok) return fail(valid.error);
    setPending(true);
    setError(null);
    if (props.mode === "signup") {
      const result = await run(() => props.submit(valid.data));
      if (!result.ok) return fail(result.error);
      if (result.data.needsEmailConfirmation) {
        setPending(false);
        return setSent(true);
      }
      router.replace("/onboarding");
    } else {
      const result = await run(() => props.submit(valid.data));
      if (!result.ok) return fail(result.error);
      router.replace(result.data.hasStore ? "/app" : "/onboarding");
    }
  }

  return (
    <div className="flex min-h-dvh flex-col md:grid md:grid-cols-2">
      <header className="on-blue px-4 pt-1 pb-8 md:flex md:flex-col md:px-12 md:pt-8">
        <div className="flex items-center justify-between">
          <Link href="/" className="inline-flex min-h-12 items-center">
            <Logo tone="onDark" className="h-9 lg:h-14" />
          </Link>
          <Prefs className="-mr-3" />
        </div>
        <h1 className="mt-3 md:my-auto">
          <span
            className={`sign cut inline-block -rotate-1 px-5 pt-3 pb-4 text-[2.3rem] md:text-7xl ${signup ? "" : "cut-green"}`}
          >
            {sent ? t.auth.sentTitle : signup ? t.auth.signupTitle : t.auth.loginTitle}
          </span>
        </h1>
      </header>

      <main className="mx-auto w-full max-w-md px-4 py-8 md:my-auto">
        {sent ? (
          <div role="status" className="flex flex-col gap-4 text-lg">
            <p>
              {t.auth.sentBefore} <strong className="[overflow-wrap:anywhere]">{email}</strong>. {t.auth.sentAfter}
            </p>
            <p>{t.auth.spam}</p>
            <Link href="/login" className="btn w-full">
              {t.titles.login}
            </Link>
            <button type="button" className="btn-text" onClick={() => setSent(false)}>
              {t.auth.otherEmail}
            </button>
          </div>
        ) : (
          <>
            <form ref={form} noValidate onSubmit={onSubmit} className="flex flex-col gap-5">
              <Field id="email" label={t.auth.email} error={error?.fields?.email}>
                {(control) => (
                  <input
                    {...control}
                    className="input"
                    type="email"
                    name="email"
                    autoComplete="email"
                    autoCapitalize="none"
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                )}
              </Field>
              <Field
                id="password"
                label={t.auth.password}
                hint={signup ? t.auth.passwordHint : undefined}
                error={error?.fields?.password}
              >
                {(control) => (
                  <div className="relative">
                    <input
                      {...control}
                      className="input pr-24"
                      type={visible ? "text" : "password"}
                      name="password"
                      autoComplete={signup ? "new-password" : "current-password"}
                      required
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                    />
                    <button
                      type="button"
                      className="btn-text absolute inset-y-0 right-1 w-20"
                      onClick={() => setVisible(!visible)}
                    >
                      {visible ? t.auth.hide : t.auth.show}
                      <span className="sr-only"> {t.auth.showSuffix}</span>
                    </button>
                  </div>
                )}
              </Field>
              <FormError error={error?.fields ? null : error} />
              <button type="submit" className="btn w-full" aria-disabled={pending}>
                {signup
                  ? pending
                    ? t.auth.creating
                    : t.auth.create
                  : pending
                    ? t.auth.loggingIn
                    : t.titles.login}
              </button>
            </form>
            <p className="mt-3 text-center">
              {signup ? t.auth.haveAccount : t.auth.newHere}{" "}
              <Link href={signup ? "/login" : "/signup"} className="btn-text">
                {signup ? t.titles.login : t.landing.start}
              </Link>
            </p>
            {signup ? (
              <p className="text-center">
                <Link href="/privacy" className="btn-text">
                  {t.titles.privacy}
                </Link>
              </p>
            ) : null}
          </>
        )}
      </main>
    </div>
  );
}
