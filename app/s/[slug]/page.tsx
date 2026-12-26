import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import { CatalogScreen } from "@/components/catalog/catalog-screen";
import { MODEL_COOKIE, pickModel } from "@/components/catalog/models";
import { createOrder } from "@/lib/server/actions/orders";
import { getPrefs } from "@/lib/server/i18n";
import { getPaymentOffer, getPublicCatalog } from "@/lib/server/queries";

export const dynamic = "force-dynamic";

const loadCatalog = cache(getPublicCatalog);

export async function generateMetadata({ params }: PageProps<"/s/[slug]">): Promise<Metadata> {
  const [result, { t }] = await Promise.all([loadCatalog((await params).slug), getPrefs()]);
  if (!result.ok) return { title: t.titles.store };
  const { name } = result.data.store;
  return { title: name, description: t.meta.catalog(name) };
}

export default async function Page({ params }: PageProps<"/s/[slug]">) {
  const { slug } = await params;
  const [result, offer, jar] = await Promise.all([loadCatalog(slug), getPaymentOffer(slug), cookies()]);
  if (!result.ok) {
    if (result.error.code === "NOT_FOUND") notFound();
    throw new Error(`Catalog could not be loaded: ${result.error.code}`);
  }
  return (
    <CatalogScreen
      catalog={result.data}
      initialModel={pickModel(jar.get(MODEL_COOKIE)?.value)}
      createOrder={offer.ok && offer.data.offered ? createOrder : null}
    />
  );
}
