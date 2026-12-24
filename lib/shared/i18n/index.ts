// lib/shared/i18n/index.ts
import { MESSAGES, type MessageKey } from "../messages";
import { ERROR_MESSAGES, type AppError, type ErrorCode } from "../result";
import { en, type Dict } from "./en";
import { es } from "./es";

export type { Dict };
export const DICTIONARIES = { en, es } satisfies Record<string, Dict>;
export type Lang = keyof typeof DICTIONARIES;
export type Theme = "light" | "dark";

export const LANG_COOKIE = "lang";
export const THEME_COOKIE = "theme";

const isLang = (value: string | undefined): value is Lang => value === "en" || value === "es";

/** The chosen language wins. Otherwise the first one the browser asks for that exists here, then English. */
export function pickLang(cookie: string | undefined, acceptLanguage: string | null): Lang {
  if (isLang(cookie)) return cookie;
  const wanted = (acceptLanguage ?? "")
    .split(",")
    .map((entry) => {
      const [tag, ...params] = entry.trim().toLowerCase().split(";");
      const q = params.map((param) => /^\s*q=([\d.]+)\s*$/.exec(param)?.[1]).find(Boolean);
      return { lang: tag.split("-")[0], q: q === undefined ? 1 : Number(q) };
    })
    .filter(({ q }) => q > 0)
    .sort((a, b) => b.q - a.q);
  return wanted.map(({ lang }) => lang).find(isLang) ?? "en";
}

/** null: follow the system. */
export function pickTheme(cookie: string | undefined): Theme | null {
  return cookie === "light" || cookie === "dark" ? cookie : null;
}

const MESSAGE_KEYS = new Map(Object.entries(MESSAGES).map(([key, text]) => [text as string, key as MessageKey]));
const ERROR_CODES = new Map(Object.entries(ERROR_MESSAGES).map(([code, text]) => [text as string, code as ErrorCode]));

/** The one place where field messages are translated. Texts written by the validation library are never shown. */
export function fieldText(t: Dict, message: string): string {
  const key = MESSAGE_KEYS.get(message);
  if (key) return t.messages[key];
  const code = ERROR_CODES.get(message);
  return code ? t.errors[code] : t.messages.invalid;
}

/** By code, except for failures on this side of the connection, which have no code of their own. */
export function errorText(t: Dict, error: AppError): string {
  const key = MESSAGE_KEYS.get(error.message);
  return key ? t.messages[key] : t.errors[error.code];
}
