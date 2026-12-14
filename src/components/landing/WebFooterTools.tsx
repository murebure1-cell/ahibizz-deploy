"use client";

import { useState } from "react";
import { localeNames } from "../../lib/i18n/locales";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import styles from "./landing.module.css";
import { useWebTheme } from "./WebHeader";
import { WebLanguageSheet } from "./WebLanguageSheet";

/** The footer's two tools: the language in its own name, and the dark theme as a toggle. */
export function WebFooterTools({ account = false }: { account?: boolean }) {
  const { t, locale } = useI18n();
  const theme = useWebTheme(account);
  const [language, setLanguage] = useState(false);
  return (
    <div className={styles.footerTools}>
      <button type="button" className={styles.tool} onClick={() => setLanguage(true)}>
        <Icon name="globe" />
        <span lang={locale}>{localeNames[locale]}</span>
      </button>
      <button
        type="button"
        className={styles.tool}
        aria-pressed={theme.dark}
        onClick={theme.toggle}
      >
        <Icon name="moon" />
        <span>{t("Tamna tema")}</span>
      </button>
      <WebLanguageSheet open={language} onClose={() => setLanguage(false)} />
    </div>
  );
}
