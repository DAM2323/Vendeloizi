import { formatPrice } from "@/lib/shared/format";
import type { Currency } from "@/lib/shared/constants";

/** Market style price: small currency, big units, raised cents. Screen readers get the plain price. */
export function Price({ amount, currency, className = "" }: { amount: number; currency: Currency; className?: string }) {
  const text = formatPrice(amount, currency);
  const space = text.indexOf(" ");
  const [units, cents] = text.slice(space + 1).split(".");
  return (
    <span className={`sign inline-flex items-start leading-none whitespace-nowrap ${className}`}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" className="mt-[0.12em] mr-[0.18em] text-[0.5em] leading-none">
        {text.slice(0, space)}
      </span>
      <span aria-hidden="true">{units}</span>
      {cents ? (
        <span
          aria-hidden="true"
          className="mt-[0.1em] ml-[0.12em] text-[0.5em] leading-none underline decoration-2 underline-offset-[0.16em]"
        >
          {cents}
        </span>
      ) : null}
    </span>
  );
}
