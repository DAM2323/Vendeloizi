import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { LangProvider } from "@/components/ui/i18n";
import { getPrefs } from "@/lib/server/i18n";
import "./globals.css";

const protest = localFont({
  src: "./fonts/protest-strike-latin.woff2",
  weight: "400",
  variable: "--font-protest",
  display: "swap",
});
const atkinson = localFont({
  src: "./fonts/atkinson-hyperlegible-next-latin.woff2",
  weight: "200 800",
  variable: "--font-atkinson",
  display: "swap",
});

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getPrefs();
  return { title: { default: t.meta.title, template: "%s | Vendeloizi" }, description: t.meta.description };
}
// The blue of the page bands, which is the same in both themes.
export const viewport: Viewport = { themeColor: "#1238c4", viewportFit: "cover" };

/** Reads the language and the theme on every request, so the first HTML is already right. No page is prerendered. */
export default async function RootLayout({ children }: { children: ReactNode }) {
  const { lang, theme } = await getPrefs();
  return (
    <html lang={lang} data-theme={theme ?? undefined} className={`${protest.variable} ${atkinson.variable}`}>
      <body>
        <LangProvider lang={lang}>{children}</LangProvider>
      </body>
    </html>
  );
}
