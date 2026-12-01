"use client";

import Link from "next/link";
import { IS_PLAY_EDITION } from "../../lib/distribution";
import { landingInstall } from "../../lib/landing";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { useOptionalAppPwa } from "../pwa/AppPwa";
import styles from "./landing-install.module.css";

/** The phone with an arrow into it, as drawn on the card. */
function InstallMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="6" y="2.5" width="12" height="19" rx="3" />
      <path d="M12 7.5v7m-3-3 3 3 3-3" />
    </svg>
  );
}

/**
 * "Instaliraj AhiBizz već sada" on the landing page (WebPocetna, WebPocetnaMobilna; approved on
 * 2026-11-30). The two stores are named as coming, in plain text: no store is live and no
 * store's mark is used. "Instaliraj" asks the browser to install the app at once when it
 * offers that (AppPwa), and otherwise opens /instaliraj with the steps for each phone.
 *
 * Nothing shows in the installed app, nor in the Play edition, which is itself the app.
 */
export function InstallCard({
  placement,
  className,
}: {
  placement: "hero" | "below";
  className?: string;
}) {
  const t = useT();
  const pwa = useOptionalAppPwa();
  if (IS_PLAY_EDITION || pwa?.installed) return null;
  const label = pwa?.prompting
    ? t("Potvrdi u pregledniku")
    : pwa?.accepted
      ? t("Instalacija je pokrenuta")
      : t(landingInstall.action);
  return (
    <div className={`${styles.card}${className ? ` ${className}` : ""}`} data-placement={placement}>
      <div className={styles.head}>
        <span className={styles.mark}>
          <InstallMark />
        </span>
        <span className={styles.words}>
          <span className={styles.title}>{t(landingInstall.title)}</span>
          <span className={styles.text}>{t(landingInstall.text)}</span>
        </span>
      </div>
      <div className={styles.row}>
        {landingInstall.stores.map((store) => (
          <span className={styles.store} key={store}>
            {store}
            <span>· {t(landingInstall.soon)}</span>
          </span>
        ))}
        <span className={styles.space} />
        {pwa?.canPrompt || pwa?.prompting || pwa?.accepted ? (
          <button
            className={styles.action}
            type="button"
            disabled={pwa.prompting || pwa.accepted}
            onClick={() => void pwa.install()}
          >
            <Icon name="download" />
            {label}
          </button>
        ) : (
          <Link className={styles.action} href={landingInstall.href}>
            <Icon name="download" />
            {label}
          </Link>
        )}
      </div>
      {pwa?.note && (
        <p className={styles.note} role="status">
          {pwa.note}
        </p>
      )}
    </div>
  );
}
