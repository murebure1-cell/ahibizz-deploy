"use client";

import Image from "next/image";
import { useState } from "react";
import { IS_PLAY_EDITION } from "../../lib/distribution";
import { landingInstall } from "../../lib/landing";
import { useT } from "../i18n/LocaleProvider";
import { WebIcon } from "../landing/web-icons";
import { useToast } from "../ui/Toast";
import { DevicePermissions } from "./AppPermissions";
import { installLabel, useAppPwa } from "./AppPwa";
import styles from "./install-page.module.css";

/**
 * /instaliraj as the fifth version draws it (prototype "Web i ulaz", instaliraj): the icon, one
 * button that installs (or shows the one line with the taps where the browser cannot), a link to
 * send to a phone, and the two stores named as coming, in plain text: no store is live and no
 * store's mark is used.
 */
export function InstallPage() {
  const t = useT();
  const pwa = useAppPwa();
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const [manualLink, setManualLink] = useState("");

  async function copyLink() {
    const link = new URL("/instaliraj", window.location.origin).href;
    try {
      if (!navigator.clipboard?.writeText) throw new Error("clipboard_unavailable");
      await navigator.clipboard.writeText(link);
      setCopied(true);
      toast(t("Link je kopiran."));
      setManualLink("");
    } catch {
      setManualLink(link);
    }
  }

  return (
    <main id="glavni-sadrzaj" className={styles.page}>
      <section className={styles.column} aria-labelledby="install-title">
        <Image
          className={styles.icon}
          src="/app-icons/icon-192.png"
          width={88}
          height={88}
          alt=""
          unoptimized
        />
        <h1 className={styles.title} id="install-title">
          {t("AhiBizz na telefonu.")}
        </h1>
        <p className={styles.lead}>{t("Direktno s tvog početnog ekrana.")}</p>
        {pwa.installed ? (
          <div className={styles.actions}>
            <p className={styles.status}>
              <WebIcon name="check" />
              <span>{t("Već koristiš AhiBizz kao aplikaciju.")}</span>
            </p>
            <div className={styles.permissions}>
              <DevicePermissions />
            </div>
          </div>
        ) : (
          <>
            <div className={styles.actions}>
              <button
                className="button button-primary"
                type="button"
                disabled={pwa.stage !== "idle"}
                aria-busy={pwa.stage === "prompting" || pwa.stage === "installing" || undefined}
                onClick={() => void pwa.install()}
              >
                <WebIcon name={pwa.stage === "installed" ? "check" : "download"} />
                {t(installLabel(pwa.stage, "Instaliraj AhiBizz"))}
              </button>
              {pwa.stage === "installed" && (
                <p className={styles.status} role="status">
                  <WebIcon name="check" />
                  <span>{t("Otvori AhiBizz s početnog ekrana.")}</span>
                </p>
              )}
              <button className="button" type="button" onClick={() => void copyLink()}>
                <WebIcon name={copied ? "check" : "copy"} />
                {copied ? t("Link je kopiran") : t("Kopiraj link za instalaciju")}
              </button>
              {manualLink && (
                <input
                  className={styles.link}
                  aria-label={t("Link za instalaciju")}
                  value={manualLink}
                  readOnly
                  onFocus={(event) => event.currentTarget.select()}
                />
              )}
            </div>
            {!IS_PLAY_EDITION && (
              <div className={styles.stores}>
                {landingInstall.stores.map((store) => (
                  <span className={styles.store} key={store}>
                    {store} <small>{t(landingInstall.soon)}</small>
                  </span>
                ))}
              </div>
            )}
          </>
        )}
      </section>
    </main>
  );
}
