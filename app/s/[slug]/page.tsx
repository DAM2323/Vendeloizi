import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { CatalogScreen } from "@/components/catalog/catalog-screen";
import { getPrefs } from "@/lib/server/i18n";
import { getPublicCatalog } from "@/lib/server/queries";

export const dynamic = "force-dynamic";

const loadCatalog = cache(getPublicCatalog);

export async function generateMetadata({ params }: PageProps<"/s/[slug]">): Promise<Metadata> {
  const [result, { t }] = await Promise.all([loadCatalog((await params).slug), getPrefs()]);
  if (!result.ok) return { title: t.titles.store };
  const { name } = result.data.store;
  return { title: name, description: t.meta.catalog(name) };
}

export default async function Page({ params }: PageProps<"/s/[slug]">) {
  const result = await loadCatalog((await params).slug);
  if (!result.ok) {
    if (result.error.code === "NOT_FOUND") notFound();
    throw new Error(`Catalog could not be loaded: ${result.error.code}`);
  }
  return <CatalogScreen catalog={result.data} />;
}
