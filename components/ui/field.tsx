import type { ReactNode } from "react";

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

export function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1 font-bold text-danger">
      {message}
    </p>
  );
}

/** Form-level error. The empty container stays mounted so the message is announced. */
export function FormError({ message, children }: { message?: string | null; children?: ReactNode }) {
  return (
    <div role="alert">
      {message ? (
        <div className="border-l-4 border-danger bg-paper px-3 py-2 text-danger">
          <p className="font-bold">{message}</p>
          {children}
        </div>
      ) : null}
    </div>
  );
}
