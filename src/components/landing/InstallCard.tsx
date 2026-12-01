"use client";

import { IS_PLAY_EDITION } from "../../lib/distribution";
import { landingInstall } from "../../lib/landing";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { installLabel, useOptionalAppPwa } from "../pwa/AppPwa";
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
 * store's mark is used. "Instaliraj" opens the browser's own install dialog where it has one
 * (AppPwa); elsewhere it shows the one line with the taps (InstallHelp). Without JavaScript it
 * leads to /instaliraj.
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
  const stage = pwa?.stage ?? "idle";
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
        {/* AppPwa turns this link into the install itself; without JavaScript it opens the page. */}
        <a
          className={styles.action}
          href={landingInstall.href}
          aria-disabled={stage === "idle" ? undefined : true}
        >
          <Icon name={stage === "installed" ? "check" : "download"} />
          {t(installLabel(stage, landingInstall.action))}
        </a>
      </div>
    </div>
  );
}
