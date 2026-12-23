import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { localeCookie, resolveLocale } from "../lib/i18n/locales";
import { overridingTranslator } from "../lib/i18n/translate-catalog";
import { publicPageMetadata } from "../lib/seo";
import { contentTextOverrides } from "./content-texts";

/** The visitor's interface language: a hand-picked one, otherwise the device language. */
export const getLocale = cache(async () => {
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);
  return resolveLocale(cookieStore.get(localeCookie)?.value, headerStore.get("accept-language"));
});

/** The built words, with the ones the administration changed (Sadržaj → Prijevodi) over them. */
export async function getTranslator() {
  const locale = await getLocale();
  return overridingTranslator(locale, await contentTextOverrides(locale));
}

/**
 * generateMetadata for a page whose title is fixed Bosnian text: export const generateMetadata =
 * titled(text). A description marked with msg() is translated too.
 */
export function titled(title: string, extra: Omit<Metadata, "title"> = {}) {
  return async (): Promise<Metadata> => {
    const t = await getTranslator();
    return {
      ...extra,
      title: t(title),
      ...(typeof extra.description === "string" ? { description: t(extra.description) } : {}),
    };
  };
}

/**
 * generateMetadata for a page search engines may index (lib/seo.ts): the title and description
 * translated, the canonical address, and the card a shared link shows.
 */
export function indexedPage(path: string, title: string, description?: string) {
  return async (): Promise<Metadata> => {
    const [locale, t] = await Promise.all([getLocale(), getTranslator()]);
    return publicPageMetadata({
      path,
      title: t(title),
      description: description ? t(description) : undefined,
      locale,
    });
  };
}
