import type { Metadata, Viewport } from "next";
import type { CSSProperties, ReactNode } from "react";
import { probaMode } from "../../scripts/proba-mode.mjs";
import { AppProviders } from "../components/design/AppProviders";
import { LocaleProvider } from "../components/i18n/LocaleProvider";
import { appearanceBootstrap, themeColors } from "../lib/appearance";
import { isRtl } from "../lib/i18n/locales";
import { localeMessages } from "../lib/i18n/translate-catalog";
import { wwwAliasBootstrap } from "../lib/origin-alias";
import { installCaptureBootstrap } from "../lib/pwa-install";
import { configuredOrigin } from "../server/auth-availability";
import { getLocale, getTranslator } from "../server/i18n";
import { siteOrigin } from "../server/site-origin";
import "./globals.css";
import "./motion.css";
import "./proba.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslator();
  const origin = siteOrigin();
  return {
    // Canonical addresses and the share picture of the indexable pages (lib/seo.ts) are written
    // relative to this; every other page stays out of search engines by the default below.
    ...(origin ? { metadataBase: new URL(origin) } : {}),
    title: { default: t("AhiBizz — lokalno počinje s ljudima"), template: "%s | AhiBizz" },
    description: t(
      "Pronađi djelatnosti u blizini, dogovori termin i poveži se s ljudima na AhiBizzu.",
    ),
    robots: { index: false, follow: false },
    manifest: "/app.webmanifest",
    appleWebApp: { capable: true, title: "AhiBizz", statusBarStyle: "default" },
    icons: {
      icon: [
        { url: "/app-icons/icon.svg", type: "image/svg+xml" },
        { url: "/app-icons/favicon-32.png", sizes: "32x32", type: "image/png" },
        { url: "/app-icons/favicon-16.png", sizes: "16x16", type: "image/png" },
        { url: "/app-icons/icon-192.png", sizes: "192x192", type: "image/png" },
      ],
      apple: [{ url: "/app-icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
    },
  };
}

/**
 * Light is the default theme whatever the device prefers (the fifth version, 2026-12-11), so the
 * browser's bar starts light; the appearance bootstrap and AppAppearance set it to the theme on
 * screen (lib/appearance.ts).
 */
export const viewport: Viewport = {
  themeColor: themeColors.light,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  const t = await getTranslator();
  const aliasBootstrap = wwwAliasBootstrap(configuredOrigin());
  // The trial app (docs/handover/PROBA.md) wears a small label beside the logo (proba.css).
  const proba = probaMode()
    ? { "data-proba": "", style: { "--proba-oznaka": JSON.stringify(t("Proba")) } as CSSProperties }
    : {};
  return (
    <html
      {...proba}
      lang={locale}
      dir={isRtl(locale) ? "rtl" : "ltr"}
      // Light is the default; the bootstrap below puts a stored choice in its place before paint.
      data-theme="light"
      data-appearance="light"
      suppressHydrationWarning
    >
      <head>
        {aliasBootstrap && (
          <script
            // biome-ignore lint/security/noDangerouslySetInnerHtml: Built only from the validated configured host; no user content.
            dangerouslySetInnerHTML={{ __html: aliasBootstrap }}
          />
        )}
        {/* The whole interface uses this face; without the preload the text would swap in late. */}
        <link
          rel="preload"
          href="/fonts/manrope-latin.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <link
          rel="preload"
          href="/fonts/manrope-latin-ext.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <script
          // biome-ignore lint/security/noDangerouslySetInnerHtml: Static first-party preference bootstrap contains no user content.
          dangerouslySetInnerHTML={{ __html: appearanceBootstrap }}
        />
        <script
          // biome-ignore lint/security/noDangerouslySetInnerHtml: Static first-party script that keeps the browser's install offer; no user content.
          dangerouslySetInnerHTML={{ __html: installCaptureBootstrap }}
        />
      </head>
      <body>
        <a className="skip-link" href="#glavni-sadrzaj">
          {t("Preskoči na sadržaj")}
        </a>
        <LocaleProvider locale={locale} messages={localeMessages(locale)}>
          <AppProviders>{children}</AppProviders>
        </LocaleProvider>
      </body>
    </html>
  );
}
