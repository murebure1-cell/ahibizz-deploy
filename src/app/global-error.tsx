"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "../components/Icon";
import { StatusScreen, statusActionClass, WarningIcon } from "../components/StatusScreen";
import {
  appearanceStorageKey,
  defaultAppearance,
  isAppearance,
  type ResolvedAppearance,
  resolveAppearance,
} from "../lib/appearance";
import { errorMessages } from "../lib/i18n/error-messages";
import { errorPageLocale, isRtl, type Locale, localeCookie } from "../lib/i18n/locales";
import { messagesTranslator } from "../lib/i18n/translate";
import "./globals.css";
import "./motion.css";

function chosenLocale(): Locale {
  const value = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${localeCookie}=`))
    ?.slice(localeCookie.length + 1);
  const languages = navigator.languages?.length ? navigator.languages : [navigator.language];
  return errorPageLocale(value, languages);
}

function chosenTheme(): ResolvedAppearance {
  let stored: unknown;
  try {
    stored = window.localStorage.getItem(appearanceStorageKey);
  } catch {}
  const appearance = isAppearance(stored) ? stored : defaultAppearance;
  return resolveAppearance(appearance, window.matchMedia("(prefers-color-scheme: dark)").matches);
}

/**
 * Board Greska when the root layout itself failed: this page replaces the whole document, so it
 * brings its own <html>, styles, language (manual choice, then device languages) and theme (the stored
 * choice), read once in the browser; the server draws the light default in Bosnian.
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const [locale, setLocale] = useState<Locale>("bs");
  const [theme, setTheme] = useState<ResolvedAppearance>("light");
  useEffect(() => {
    setLocale(chosenLocale());
    setTheme(chosenTheme());
    console.error(error);
  }, [error]);
  const t = messagesTranslator(locale, errorMessages[locale] ?? null);
  return (
    <html lang={locale} dir={isRtl(locale) ? "rtl" : "ltr"} data-theme={theme}>
      <body>
        <title>{t("Nešto nije u redu")}</title>
        <StatusScreen
          tone="danger"
          icon={<WarningIcon />}
          title={t("Nešto nije u redu")}
          text={t("Nismo uspjeli učitati stranicu. Tvoji podaci su sigurni.")}
          home="/"
          homeLabel={t("AhiBizz — početna")}
        >
          <button type="button" className={statusActionClass.primary} onClick={() => retry()}>
            <Icon name="refresh" aria-hidden="true" />
            {t("Pokušaj ponovo")}
          </button>
          <Link className={statusActionClass.secondary} href="/pomoc#kontakt">
            {t("Piši podršci")}
          </Link>
        </StatusScreen>
      </body>
    </html>
  );
}
