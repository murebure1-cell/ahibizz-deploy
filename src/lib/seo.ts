import type { Metadata } from "next";
import type { Locale } from "./i18n/locales";

/**
 * The owner's decision of 2026-12-03: the public pages may be found by search engines; every
 * page behind sign-in, the sign-in pages themselves and "Uskoro otvaramo" stay out (the root
 * layout's noindex default). The sitemap lists exactly these pages and robots.txt blocks none
 * of them. Businesses and articles are not listed until the owner decides on them at the opening.
 */
const allIndexablePaths = [
  "/",
  "/ekosistem",
  "/zajednica",
  "/investment",
  "/pomoc",
  "/o-nama",
  "/privatnost",
  "/pravila-zajednice",
  "/brisanje-naloga",
  "/instaliraj",
] as const;

/** Closed in the Play edition (next.config.ts), where "/" is the directory home, not the landing. */
const webOnlyPaths = new Set<string>([
  "/",
  "/ekosistem",
  "/zajednica",
  "/investment",
  "/instaliraj",
]);

/** The indexable pages of this edition. */
export function indexablePaths(playEdition: boolean): string[] {
  return allIndexablePaths.filter((path) => !playEdition || !webOnlyPaths.has(path));
}

/** The picture shared links show: the logo on graphite, 1200 by 630 (scripts/og-image.mjs). */
export const shareImage = {
  url: "/og/ahibizz-1200x630.png",
  width: 1200,
  height: 630,
  alt: "AhiBizz",
} as const;

const openGraphLocales: Record<Locale, string> = {
  bs: "bs_BA",
  en: "en_US",
  de: "de_DE",
  ar: "ar_AR",
  tr: "tr_TR",
};

/**
 * The metadata of one indexable page, from already translated words. Addresses are relative:
 * the root layout's `metadataBase` (the configured site origin) makes them whole.
 */
export function publicPageMetadata({
  path,
  title,
  description,
  locale,
}: {
  path: string;
  title: string;
  description?: string;
  locale: Locale;
}): Metadata {
  return {
    title,
    ...(description ? { description } : {}),
    robots: { index: true, follow: true },
    alternates: { canonical: path },
    openGraph: {
      type: "website",
      siteName: "AhiBizz",
      locale: openGraphLocales[locale],
      url: path,
      title,
      ...(description ? { description } : {}),
      images: [shareImage],
    },
    twitter: {
      card: "summary_large_image",
      title,
      ...(description ? { description } : {}),
      images: [shareImage.url],
    },
  };
}

/**
 * The landing page's Organization, with only what the site itself shows. `<` is escaped so the
 * text can never close the script element it stands in.
 */
export function organizationJsonLd(origin: string, description: string): string {
  return JSON.stringify({
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "AhiBizz",
    url: `${origin}/`,
    logo: `${origin}/app-icons/icon-512.png`,
    description,
  }).replace(/</g, "\\u003c");
}
