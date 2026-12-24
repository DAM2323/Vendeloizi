"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useT } from "./i18n";
import { BackIcon } from "./icons";

export function PageHeader({
  title,
  backHref,
  children,
}: {
  title: string;
  backHref: string;
  children?: ReactNode;
}) {
  const t = useT();
  return (
    <header className="flex min-h-16 items-center gap-1 pr-4 pl-1">
      <Link href={backHref} aria-label={t.common.back} className="grid size-12 shrink-0 place-items-center">
        <BackIcon />
      </Link>
      <h1 className="sign min-w-0 flex-1 text-2xl [overflow-wrap:anywhere]">{title}</h1>
      {children}
    </header>
  );
}
