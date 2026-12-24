import Link from "next/link";
import type { ReactNode } from "react";
import { BackIcon } from "./icons";

export function PageHeader({
  title,
  backHref,
  backLabel = "Back to my garments",
  children,
}: {
  title: string;
  backHref: string;
  backLabel?: string;
  children?: ReactNode;
}) {
  return (
    <header className="flex min-h-16 items-center gap-1 pr-4 pl-1">
      <Link href={backHref} aria-label={backLabel} className="grid size-12 shrink-0 place-items-center">
        <BackIcon />
      </Link>
      <h1 className="sign min-w-0 flex-1 text-2xl [overflow-wrap:anywhere]">{title}</h1>
      {children}
    </header>
  );
}
