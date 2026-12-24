"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import type { AppError, Result } from "@/lib/shared/result";
import { loginSchema, signUpSchema, type LoginInput, type SignUpInput } from "@/lib/shared/schemas";
import { check, focusFirstError, run } from "@/components/ui/client";
import { Field, FormError } from "@/components/ui/field";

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
      <div className="on-blue px-4 pt-1 pb-8 md:flex md:flex-col md:px-12 md:pt-8">
        <Link href="/" className="sign inline-flex min-h-12 items-center text-[1.4375rem]">
          Vendeloizi
        </Link>
        <h1 className="mt-3 md:my-auto">
          <span
            className={`sign cut inline-block -rotate-1 px-5 pt-3 pb-4 text-[2.3rem] md:text-7xl ${signup ? "" : "cut-green"}`}
          >
            {sent ? "Check your email" : signup ? "Open your store" : "Welcome back"}
          </span>
        </h1>
      </div>

      <main className="mx-auto w-full max-w-md px-4 py-8 md:my-auto">
        {sent ? (
          <div role="status" className="flex flex-col gap-4 text-lg">
            <p>
              We sent a link to <strong className="[overflow-wrap:anywhere]">{email}</strong>. Open it to confirm your
              account, then log in.
            </p>
            <p>If it is not there in a few minutes, look in your spam folder.</p>
            <Link href="/login" className="btn w-full">
              Log in
            </Link>
            <button type="button" className="btn-text" onClick={() => setSent(false)}>
              Use another email
            </button>
          </div>
        ) : (
          <>
            <form ref={form} noValidate onSubmit={onSubmit} className="flex flex-col gap-5">
              <Field id="email" label="Email" error={error?.fields?.email}>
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
                label="Password"
                hint={signup ? "At least 8 characters." : undefined}
                error={error?.fields?.password}
              >
                {(control) => (
                  <div className="relative">
                    <input
                      {...control}
                      className="input pr-20"
                      type={visible ? "text" : "password"}
                      name="password"
                      autoComplete={signup ? "new-password" : "current-password"}
                      required
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                    />
                    <button
                      type="button"
                      className="btn-text absolute inset-y-0 right-1 w-16"
                      onClick={() => setVisible(!visible)}
                    >
                      {visible ? "Hide" : "Show"}
                      <span className="sr-only"> password</span>
                    </button>
                  </div>
                )}
              </Field>
              <FormError message={error && !error.fields ? error.message : null} />
              <button type="submit" className="btn w-full" aria-disabled={pending}>
                {signup
                  ? pending
                    ? "Creating account..."
                    : "Create account"
                  : pending
                    ? "Logging in..."
                    : "Log in"}
              </button>
            </form>
            <p className="mt-3 text-center">
              {signup ? "Already have an account? " : "New here? "}
              <Link href={signup ? "/login" : "/signup"} className="btn-text">
                {signup ? "Log in" : "Start free"}
              </Link>
            </p>
            {signup ? (
              <p className="text-center">
                <Link href="/privacy" className="btn-text">
                  What we do with your data
                </Link>
              </p>
            ) : null}
          </>
        )}
      </main>
    </div>
  );
}
