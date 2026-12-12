"use client";

import { IS_PLAY_EDITION } from "../../lib/distribution";
import { landingInstall } from "../../lib/landing";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { installLabel, useOptionalAppPwa } from "../pwa/AppPwa";
import styles from "./landing-install.module.css";

/**
 * "Instaliraj AhiBizz već sada" in the landing page's closing call, as drawn in the fifth version
 * (prototype "Web i ulaz", instaliraj-karta): the app's icon, the title, one line, the two stores
 * marked "uskoro" and the button. The two stores are named as coming, in plain text: no store is live and no
 * store's mark is used. "Instaliraj" opens the browser's own install dialog where it has one
 * (AppPwa); elsewhere it shows the one line with the taps (InstallHelp). Without JavaScript it
 * leads to /instaliraj.
 *
 * Nothing shows in the installed app, nor in the Play edition, which is itself the app.
 */
export function InstallCard({ className }: { className?: string }) {
  const t = useT();
  const pwa = useOptionalAppPwa();
  if (IS_PLAY_EDITION || pwa?.installed) return null;
  const stage = pwa?.stage ?? "idle";
  return (
    <div className={`${styles.card}${className ? ` ${className}` : ""}`}>
      <img className={styles.icon} src="/app-icons/icon.svg" alt="" width={64} height={64} />
      <h3 className={styles.title}>{t(landingInstall.title)}</h3>
      <p className={styles.text}>{t(landingInstall.text)}</p>
      <div className={styles.stores}>
        {landingInstall.stores.map((store) => (
          <span className={styles.store} key={store}>
            {store} <small>{t(landingInstall.soon)}</small>
          </span>
        ))}
      </div>
      <div>
        {/* AppPwa turns this link into the install itself; without JavaScript it opens the page. */}
        <a
          className="button button-primary"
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
