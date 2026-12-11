"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { localDate } from "../../lib/display-date";
import {
  createModerationApi,
  moderationRules,
  type OwnBusinessWarnings,
  ownWarningsNewestFirst,
  warningLimit,
} from "../../lib/moderation";
import { reportUrl } from "../../lib/support-requests";
import { useI18n } from "../i18n/LocaleProvider";
import styles from "./moderation.module.css";
import own from "./OwnerWarnings.module.css";

const api = createModerationApi();

/**
 * The signed-in owner's warnings by business, read once while "Moje djelatnosti" is shown. A
 * failed read shows nothing: the warnings also reach the owner by e-mail.
 */
export function useOwnWarnings(enabled: boolean): Map<string, OwnBusinessWarnings> {
  const [byBusiness, setByBusiness] = useState(() => new Map<string, OwnBusinessWarnings>());
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    api
      .own(controller.signal)
      .then((items) => {
        if (!controller.signal.aborted)
          setByBusiness(new Map(items.map((item) => [item.businessId, item])));
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [enabled]);
  return byBusiness;
}

/**
 * Screen 6 inside one business's card: the count to three, every warning of the business newest
 * first with its number, day, rule and what was found (the owner's decision of 2026-12-01), what
 * the third one does, the rules, and an appeal against each warning (decision of 2026-12-02). For a suspended business this box
 * is the only place that says so; the card's own status is left out (BusinessManager).
 */
export function OwnerWarnings({ warnings }: { warnings: OwnBusinessWarnings | undefined }) {
  const { t, locale } = useI18n();
  const idPrefix = useId();
  if (!warnings) return null;
  const items = ownWarningsNewestFirst(warnings.warnings);
  if (!warnings.suspended && items.length === 0)
    return (
      <span className={own.clear} data-kind="ok">
        {t("Bez opomena")}
      </span>
    );
  return (
    <section
      className={styles.owner}
      data-tone={warnings.suspended ? "danger" : "warning"}
      aria-label={t("Opomene")}
    >
      {/* "Opomena N od 3" is said once: by the newest item when the list is shown. */}
      {(warnings.suspended || items.length === 0) && (
        <span className={styles.pill} data-kind="bad">
          {warnings.suspended
            ? t("Suspendovana")
            : t("Opomena {count} od 3", { count: warnings.count })}
        </span>
      )}
      {items.length > 0 && (
        <ol className={styles.ownerList}>
          {items.map((warning) => (
            <li key={warning.id}>
              <p className={styles.small} id={`${idPrefix}-${warning.id}`}>
                {t("Opomena {count} od 3", { count: warning.sequence })} ·{" "}
                {localDate(warning.issuedAt, locale)}
              </p>
              <p>
                <b>{t(moderationRules[warning.rule])}.</b> <bdi>{warning.finding}</bdi>
                {warning.checkedOn &&
                  ` ${t("Utvrđeno nenajavljenom provjerom {date}", {
                    date: localDate(warning.checkedOn, locale),
                  })}`}
              </p>
              <Link
                className={styles.ownerAppeal}
                href={reportUrl("warning", warning.id)}
                prefetch={false}
                aria-describedby={`${idPrefix}-${warning.id}`}
              >
                {t("Uloži žalbu")}
              </Link>
            </li>
          ))}
        </ol>
      )}
      <p className={styles.small}>
        {warnings.suspended || warnings.count >= warningLimit
          ? t(
              "Djelatnost se ne vidi u pretrazi, na mapi ni na svojoj stranici. Nalog i ostale djelatnosti ostaju.",
            )
          : t("Treća opomena suspenduje ovu djelatnost. Nalog i ostale djelatnosti nisu pogođeni.")}
      </p>
      <div className={styles.ownerLinks}>
        <Link className={styles.button} href="/pravila-zajednice" prefetch={false}>
          {t("Pravila")}
        </Link>
      </div>
      <p className={styles.small}>
        {t("Ako misliš da opomena nije tačna, uloži žalbu. Odgovor stiže na email.")}
      </p>
    </section>
  );
}
