"use client";

import type { AnalyticsPeriod } from "../../lib/account-analytics";
import { useT } from "../i18n/LocaleProvider";
import { ScreenBar } from "../ui/Rows";
import { AnalyticsView } from "./AnalyticsView";
import styles from "./analytics.module.css";
import { useWide } from "./use-wide";

/** "Analitika" as a page of its own; the profile's tab shows the same numbers. */
export function AnalyticsScreen({
  accountId,
  business,
  days,
}: {
  accountId: string;
  business: string | null;
  days: AnalyticsPeriod;
}) {
  const t = useT();
  // On a computer the page is called as its item of the side menu.
  const wide = useWide();
  return (
    <>
      <ScreenBar
        title={wide ? t("Statistika") : t("Analitika")}
        backHref="/nalog"
        backLabel={t("Moj profil")}
      />
      <div className={styles.screen}>
        <AnalyticsView accountId={accountId} initialBusiness={business} initialDays={days} />
      </div>
    </>
  );
}
