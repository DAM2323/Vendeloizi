"use client";

import { startTransition } from "react";
import { refreshPage } from "@/lib/server/actions/prefs";
import { LANG_COOKIE, THEME_COOKIE } from "@/lib/shared/i18n";
import { MoonIcon, SunIcon } from "./icons";
import { useLang, useT } from "./i18n";

const YEAR = 60 * 60 * 24 * 365;

/** Keeps a choice on this device, where the server can read it before the first paint. */
export function remember(name: string, value: string | null) {
  const secure = window.location.protocol === "https:" ? "; secure" : "";
  document.cookie = `${name}=${value ?? ""}; path=/; max-age=${value ? YEAR : 0}; samesite=lax${secure}`;
}

function switchTheme() {
  const root = document.documentElement;
  // The stylesheet sets color-scheme from the choice or from the system, so it always tells what is on screen.
  const next = getComputedStyle(root).colorScheme === "dark" ? "light" : "dark";
  remember(THEME_COOKIE, next);
  root.dataset.theme = next;
}

/** Language and theme, 48 px each. The theme icon is chosen in CSS because the server cannot know the system theme. */
export function Prefs({ className = "" }: { className?: string }) {
  const { lang, setLang } = useLang();
  const t = useT();
  const other = lang === "en" ? "es" : "en";

  function switchLang() {
    remember(LANG_COOKIE, other);
    document.documentElement.lang = other;
    setLang(other);
    // Only the page title is still in the old language. Offline it stays so until the next page.
    startTransition(() => refreshPage().catch(() => {}));
  }

  return (
    <div role="group" aria-label={t.prefs.title} className={`flex shrink-0 ${className}`}>
      <button type="button" lang={other} className="grid size-12 place-items-center font-bold" onClick={switchLang}>
        <span aria-hidden="true" className="underline underline-offset-4">
          {other.toUpperCase()}
        </span>
        <span className="sr-only">{t.prefs.switchLang}</span>
      </button>
      <button type="button" className="grid size-12 place-items-center" onClick={switchTheme}>
        <span className="when-light">
          <MoonIcon width={24} height={24} />
          <span className="sr-only">{t.prefs.toDark}</span>
        </span>
        <span className="when-dark">
          <SunIcon width={24} height={24} />
          <span className="sr-only">{t.prefs.toLight}</span>
        </span>
      </button>
    </div>
  );
}
