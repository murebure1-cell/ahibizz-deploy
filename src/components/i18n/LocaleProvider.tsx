"use client";

import { createContext, type ReactNode, useContext, useMemo } from "react";
import type { Locale } from "../../lib/i18n/locales";
import { overridingTranslator, type Translate, translator } from "../../lib/i18n/translate";

const LocaleContext = createContext<{ locale: Locale; t: Translate }>({
  locale: "bs",
  t: translator("bs"),
});

export function LocaleProvider({
  locale,
  overrides,
  children,
}: {
  locale: Locale;
  /** The owner's own texts for this part of the page (the landing editor), already in `locale`. */
  overrides?: Record<string, string>;
  children: ReactNode;
}) {
  const value = useMemo(
    () => ({
      locale,
      t: overrides ? overridingTranslator(locale, overrides) : translator(locale),
    }),
    [locale, overrides],
  );
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useT() {
  return useContext(LocaleContext).t;
}

/** Translation together with the language, for screens that also format dates and numbers. */
export function useI18n() {
  return useContext(LocaleContext);
}
