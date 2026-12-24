"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import type { AppError, Result } from "@/lib/shared/result";
import type { Store } from "@/lib/shared/types";
import { run } from "@/components/ui/client";
import { FormError } from "@/components/ui/field";
import { useT } from "@/components/ui/i18n";
import { CameraIcon } from "@/components/ui/icons";
import { Logo } from "@/components/ui/logo";

type Section = "overview" | "garments" | "sales" | "store";
const HREF: Record<Section, string> = {
  overview: "/app",
  garments: "/app/garments",
  sales: "/app/sales",
  store: "/app/settings",
};
const SECTIONS = Object.keys(HREF) as Section[];

/** Width of every page of the panel. */
export const WIDTH = "mx-auto w-full max-w-[112rem] px-4 lg:px-8 xl:px-11";

/** Navigation of the seller: on the left on computers, at the bottom on phones. `path` is for the gallery. */
export function PanelFrame({
  store,
  logOut,
  path,
  children,
}: {
  store: Pick<Store, "name" | "slug">;
  logOut: () => Promise<Result<null>>;
  path?: string;
  children: ReactNode;
}) {
  const t = useT();
  const router = useRouter();
  const here = usePathname();
  const pathname = path ?? here;
  const [error, setError] = useState<AppError | null>(null);
  const inGarment = pathname.startsWith("/app/products/");
  const section = inGarment ? "garments" : SECTIONS.find((item) => HREF[item] === pathname);
  const names: Record<Section, string> = {
    overview: t.titles.overview,
    garments: t.nav.garments,
    sales: t.titles.sales,
    store: t.nav.store,
  };
  const link = (item: Section) => ({
    href: HREF[item],
    children: names[item],
    "aria-current": item !== section ? undefined : inGarment ? ("true" as const) : ("page" as const),
  });

  return (
    <div className="panel lg:grid lg:grid-cols-[15.625rem_minmax(0,1fr)]">
      <aside className="on-blue sticky top-0 flex h-dvh flex-col gap-1.5 overflow-y-auto px-4.5 py-6 max-lg:hidden">
        <Logo tone="onDark" className="ml-3 h-9 self-start" />
        <p className="sign mt-3 border-t-2 border-chalk/30 px-3 pt-4 pb-3 text-[1.5625rem] [overflow-wrap:anywhere]">{store.name}</p>
        <nav aria-label={t.nav.label}>
          <ul className="flex flex-col gap-1.5">
            {SECTIONS.map((item) => (
              <li key={item}>
                <Link
                  {...link(item)}
                  className="flex min-h-12 items-center rounded-control px-3 font-bold underline-offset-4 hover:underline aria-[current]:bg-chalk aria-[current]:text-coal"
                />
              </li>
            ))}
          </ul>
        </nav>
        <Link href="/app/new" className="btn my-4 min-h-14 bg-lemon text-coal">
          {t.inventory.snap}
        </Link>
        <Link href={`/s/${store.slug}`} className="flex min-h-12 items-center px-3 font-bold underline-offset-4 hover:underline">
          {t.nav.asCustomer}
        </Link>
        <div className="mt-auto">
          <FormError error={error} />
          <button
            type="button"
            className="flex min-h-12 w-full items-center px-3 font-bold underline-offset-4 hover:underline"
            onClick={async () => {
              const result = await run(logOut);
              if (result.ok) router.replace("/login");
              else setError(result.error);
            }}
          >
            {t.common.logOut}
          </button>
        </div>
      </aside>

      <div className="flex min-h-dvh min-w-0 flex-col">
        {inGarment ? null : (
          <header className="on-blue lg:hidden">
            <div className="flex min-h-14 items-center justify-between gap-3 px-4 py-1">
              <p className="sign min-w-0 truncate py-1 text-[1.4375rem]">{store.name}</p>
              <Link href={`/s/${store.slug}`} className="btn-text shrink-0">
                {t.inventory.viewStore}
              </Link>
            </div>
          </header>
        )}
        {children}
        <nav
          aria-label={t.nav.label}
          className="sticky bottom-0 z-10 flex h-(--bar) items-center border-t-[3px] border-ink bg-paper px-1 pb-[env(safe-area-inset-bottom)] lg:hidden"
        >
          <ul className="mx-auto grid w-full max-w-lg grid-cols-[1fr_1fr_1.2fr_1fr_1fr] items-center">
            {SECTIONS.flatMap((item) => [
              ...(item === "sales"
                ? [
                    <li key="snap" className="px-1">
                      <Link
                        href="/app/new"
                        aria-label={t.inventory.snap}
                        className="btn min-h-14 w-full flex-col gap-0 px-1 py-1 text-[1.0625rem]"
                      >
                        <CameraIcon width={24} height={24} />
                        {t.nav.snap}
                      </Link>
                    </li>,
                  ]
                : []),
              <li key={item}>
                <Link
                  {...link(item)}
                  className="flex min-h-14 items-center justify-center text-center text-[0.875rem] leading-tight font-bold decoration-[3px] underline-offset-[6px] aria-[current]:underline"
                />
              </li>,
            ])}
          </ul>
        </nav>
      </div>
    </div>
  );
}
