"use client";

import Link from "next/link";
import styles from "../content-hub/help.module.css";
import { WebLanguageChoice } from "../landing/WebLanguageSheet";
import { WebIcon } from "../landing/web-icons";
import { useT } from "./LocaleProvider";

/**
 * The language page as the fifth version draws it (prototype "Web i ulaz", jezik): the heading,
 * its line and the language tiles, one choice applied at once and kept on this device. With the
 * app open its menu leads here, so the page leads back to it; while the app is closed for the
 * visitor the web frame around it is the way on.
 */
export function LanguageScreen({ backHref }: { backHref?: string }) {
  const t = useT();
  return (
    <main id="glavni-sadrzaj" className={styles.page} data-width="narrow">
      {backHref && (
        <nav className={styles.crumbs} aria-label={t("Nazad")}>
          <Link href={backHref}>
            <WebIcon name="back" size={14} />
            {t("Meni")}
          </Link>
        </nav>
      )}
      <h1 className={styles.title}>{t("Jezik")}</h1>
      <p className={styles.lead}>{t("Jezik aplikacije")}</p>
      <div className={styles.choice}>
        <WebLanguageChoice name="jezik-stranica" />
      </div>
    </main>
  );
}
