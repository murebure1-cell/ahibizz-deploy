"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Icon } from "../components/Icon";
import { useT } from "../components/i18n/LocaleProvider";
import { StatusScreen, statusActionClass, WarningIcon } from "../components/StatusScreen";

/**
 * Board Greska: a page that failed while drawing. The root layout, the theme and the language
 * stay; "Pokušaj ponovo" fetches and draws the page again (Next's retry), support is one tap away.
 */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useT();
  useEffect(() => {
    // The server log carries the cause under the digest; the browser keeps only this trace.
    console.error(error);
  }, [error]);
  return (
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
  );
}
