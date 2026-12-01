"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { localDate } from "../../lib/display-date";
import {
  createModerationApi,
  moderationRules,
  type OwnBusinessWarnings,
  warningLimit,
} from "../../lib/moderation";
import { reportUrl } from "../../lib/support-requests";
import { useI18n } from "../i18n/LocaleProvider";
import styles from "./moderation.module.css";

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
 * Screen 6 inside one business's card: the count to three, the latest warning with its rule and
 * what was found, what the third one does, and the ways to the rules and to support.
 */
export function OwnerWarnings({ warnings }: { warnings: OwnBusinessWarnings | undefined }) {
  const { t, locale } = useI18n();
  if (!warnings) return null;
  const latest = warnings.warnings.at(-1);
  if (!warnings.suspended && !latest)
    return (
      <span className={styles.pill} data-kind="ok">
        {t("Bez opomena")}
      </span>
    );
  return (
    <section
      className={styles.owner}
      data-tone={warnings.suspended ? "danger" : "warning"}
      aria-label={t("Opomene")}
    >
      <span className={styles.pill} data-kind="bad">
        {warnings.suspended
          ? t("Suspendovana")
          : t("Opomena {count} od 3", { count: warnings.count })}
      </span>
      {latest && (
        <p>
          <b>{t(moderationRules[latest.rule])}.</b> <bdi>{latest.finding}</bdi>
          {latest.checkedOn &&
            ` ${t("Utvrđeno nenajavljenom provjerom {date}.", {
              date: localDate(latest.checkedOn, locale),
            })}`}
        </p>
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
        {latest && (
          <Link
            className={styles.button}
            data-kind="main"
            href={reportUrl("warning", latest.id)}
            prefetch={false}
          >
            {t("Piši podršci")}
          </Link>
        )}
      </div>
      <p className={styles.small}>
        {t("Ako misliš da opomena nije tačna, piši podršci. Odgovor stiže na email.")}
      </p>
    </section>
  );
}
