"use client";

import Image from "next/image";
import { useState } from "react";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { useToast } from "../ui/Toast";
import { DevicePermissions } from "./AppPermissions";
import { installLabel, useAppPwa } from "./AppPwa";
import styles from "./pwa.module.css";

/**
 * /instaliraj, short: the icon, one button that installs (or shows the one line with the taps
 * where the browser cannot), and a link to send to a phone.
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
      <section className={styles.card} aria-labelledby="install-title">
        <Image
          className={styles.icon}
          src="/app-icons/icon-192.png"
          width={76}
          height={76}
          alt=""
          unoptimized
        />
        <h1 id="install-title">{t("AhiBizz na telefonu.")}</h1>
        <p className={styles.intro}>{t("Direktno s tvog početnog ekrana.")}</p>
        {pwa.installed ? (
          <>
            <p className={styles.installed}>
              <Icon name="check" /> {t("Već koristiš AhiBizz kao aplikaciju.")}
            </p>
            <DevicePermissions />
          </>
        ) : (
          <>
            <button
              className={styles.install}
              type="button"
              disabled={pwa.stage !== "idle"}
              onClick={() => void pwa.install()}
            >
              <Icon name={pwa.stage === "installed" ? "check" : "download"} />
              {t(installLabel(pwa.stage, "Instaliraj AhiBizz"))}
            </button>
            {pwa.stage === "installed" && (
              <p className={styles.status} role="status">
                {t("Otvori AhiBizz s početnog ekrana.")}
              </p>
            )}
            <button className={styles.copy} type="button" onClick={() => void copyLink()}>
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
          </>
        )}
      </section>
    </main>
  );
}
