"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { DICTIONARIES, type Dict, type Lang } from "@/lib/shared/i18n";

const LangContext = createContext<{ lang: Lang; setLang: (lang: Lang) => void } | null>(null);

/**
 * Holds the language of the interface. Switching only changes state, so forms and uploads are not touched,
 * and it works without a connection. A newer answer from the server wins over an older choice.
 */
export function LangProvider({ lang: fromServer, children }: { lang: Lang; children: ReactNode }) {
  const [choice, setChoice] = useState<{ lang: Lang; over: Lang } | null>(null);
  const lang = choice?.over === fromServer ? choice.lang : fromServer;
  return (
    <LangContext value={{ lang, setLang: (next) => setChoice({ lang: next, over: fromServer }) }}>{children}</LangContext>
  );
}

export function useLang() {
  const value = useContext(LangContext);
  if (!value) throw new Error("LangProvider is missing.");
  return value;
}
export const useT = (): Dict => DICTIONARIES[useLang().lang];
