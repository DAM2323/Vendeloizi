import type { ReactNode } from "react";
import { errorText, fieldText } from "@/lib/shared/i18n";
import type { AppError } from "@/lib/shared/result";
import { useT } from "./i18n";

export type FieldControlProps = {
  id: string;
  "aria-invalid": true | undefined;
  "aria-describedby": string | undefined;
};

/** Label, optional hint and error, all tied to the control through the props it hands out. */
export function Field({
  id,
  label,
  hint,
  error,
  className,
  children,
}: {
  id: string;
  label: ReactNode;
  hint?: ReactNode;
  error?: string;
  className?: string;
  children: (props: FieldControlProps) => ReactNode;
}) {
  const described = [hint ? `${id}-hint` : "", error ? `${id}-error` : ""].filter(Boolean).join(" ");
  return (
    <div className={className}>
      <label htmlFor={id} className="label">
        {label}
      </label>
      {children({ id, "aria-invalid": error ? true : undefined, "aria-describedby": described || undefined })}
      {hint ? (
        <p id={`${id}-hint`} className="mt-1 text-base text-soft">
          {hint}
        </p>
      ) : null}
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}

/** `message` is the English text of the schemas; it is translated here. */
export function FieldError({ id, message }: { id: string; message?: string }) {
  const t = useT();
  if (!message) return null;
  return (
    <p id={id} className="mt-1 font-bold text-danger">
      {fieldText(t, message)}
    </p>
  );
}

/** Form-level error. The empty container stays mounted so the message is announced. */
export function FormError({ error }: { error?: AppError | null }) {
  const t = useT();
  return (
    <div role="alert">
      {error ? (
        <p className="border-l-4 border-danger bg-paper px-3 py-2 font-bold text-danger">{errorText(t, error)}</p>
      ) : null}
    </div>
  );
}
