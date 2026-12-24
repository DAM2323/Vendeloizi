import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { CatalogScreen } from "@/components/catalog/catalog-screen";
import { getPublicCatalog } from "@/lib/server/queries";

export const dynamic = "force-dynamic";

const loadCatalog = cache(getPublicCatalog);

export async function generateMetadata({ params }: PageProps<"/s/[slug]">): Promise<Metadata> {
  const result = await loadCatalog((await params).slug);
  if (!result.ok) return { title: "Store" };
  const { name } = result.data.store;
  return { title: name, description: `See what ${name} has today and order by WhatsApp.` };
}

export default async function Page({ params }: PageProps<"/s/[slug]">) {
  const result = await loadCatalog((await params).slug);
  if (!result.ok) {
    if (result.error.code === "NOT_FOUND") notFound();
    throw new Error(`Catalog could not be loaded: ${result.error.code}`);
  }
  return <CatalogScreen catalog={result.data} />;
}
