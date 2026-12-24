import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Gallery } from "@/components/dev/gallery";

export const metadata: Metadata = { title: "Screens", robots: { index: false } };

/** Every screen and state with made-up data. Development only. */
export default async function Page({ searchParams }: PageProps<"/dev/screens">) {
  if (process.env.NODE_ENV === "production") notFound();
  const { s } = await searchParams;
  return <Gallery screen={typeof s === "string" ? s : null} />;
}
