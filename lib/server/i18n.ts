import "server-only";
import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { DICTIONARIES, LANG_COOKIE, pickLang, pickTheme, THEME_COOKIE, type Dict, type Lang, type Theme } from "@/lib/shared/i18n";

/** Language and theme of this request. theme is null when the visitor has not chosen one. */
export async function getPrefs(): Promise<{ lang: Lang; theme: Theme | null; t: Dict }> {
  const [jar, head] = await Promise.all([cookies(), headers()]);
  const lang = pickLang(jar.get(LANG_COOKIE)?.value, head.get("accept-language"));
  return { lang, theme: pickTheme(jar.get(THEME_COOKIE)?.value), t: DICTIONARIES[lang] };
}

/** A generateMetadata that only sets the translated page title. */
export const titled = (key: keyof Dict["titles"], more: Metadata = {}) => async (): Promise<Metadata> => ({
  ...more,
  title: (await getPrefs()).t.titles[key],
});
