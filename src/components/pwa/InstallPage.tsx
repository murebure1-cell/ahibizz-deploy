"use client";

import Image from "next/image";
import { useState } from "react";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { Row, RowGroup, rowStyles, ScreenBar } from "../ui/Rows";
import { useToast } from "../ui/Toast";
import { DevicePermissions } from "./AppPermissions";
import { installLabel, useAppPwa } from "./AppPwa";
import styles from "./pwa.module.css";

/**
 * /instaliraj as drawn (DodatnoApp, 2026-12-16): where AhiBizz installs (Android, iPhone, a
 * computer) and the iPhone's taps, then one button that installs (or shows the taps where the
 * browser cannot), and a link to send to a phone.
 */
export function InstallPage({ backHref, backLabel }: { backHref: string; backLabel: string }) {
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
    <main id="glavni-sadrzaj" className={rowStyles.screen}>
      <ScreenBar title={t("Instaliraj AhiBizz")} backHref={backHref} backLabel={backLabel} />
      <p className={rowStyles.lead}>{t("Na telefon ili računar, bez trgovine aplikacija.")}</p>
      {pwa.installed ? (
        <>
          <section
            className={`${rowStyles.infoCard} ${styles.card}`}
            aria-labelledby="install-title"
          >
            <Image
              className={styles.icon}
              src="/app-icons/icon-192.png"
              width={64}
              height={64}
              alt=""
              unoptimized
            />
            <h2 id="install-title">{t("AhiBizz na telefonu.")}</h2>
            <p className={styles.installed}>
              <Icon name="check" /> {t("Već koristiš AhiBizz kao aplikaciju.")}
            </p>
          </section>
          <DevicePermissions />
        </>
      ) : (
        <>
          {/* As drawn (DodatnoApp, 2026-12-16): where it installs, then the iPhone's taps. */}
          <RowGroup>
            <Row icon="mobile" title="Android" sub={t("Chrome → meni → Instaliraj aplikaciju")} />
            <Row
              icon="mobile"
              title="iPhone"
              sub={t("Safari → Podijeli → Dodaj na početni ekran")}
            />
            <Row
              icon="download"
              title={t("Računar")}
              sub={t("Chrome ili Edge → ikona Instaliraj u adresnoj traci")}
            />
          </RowGroup>
          <RowGroup title={t("Na iPhoneu, korak po korak")}>
            <Row icon="globe" title={t("1. Otvori ahibizz.com u Safariju")} />
            <Row icon="share" title={t("2. Dodirni Podijeli")} />
            <Row icon="plus" title={t("3. Izaberi Dodaj na početni ekran")} />
          </RowGroup>
          <div className={rowStyles.actions}>
            {/* One press installs where the browser has its own dialog; elsewhere it shows the taps. */}
            <button
              className="button button-primary"
              type="button"
              disabled={pwa.stage !== "idle"}
              onClick={() => void pwa.install()}
            >
              <Icon name={pwa.stage === "installed" ? "check" : "download"} />
              {t(installLabel(pwa.stage, "Instaliraj AhiBizz"))}
            </button>
            <button className="button" type="button" onClick={() => void copyLink()}>
              {copied ? t("Link je kopiran") : t("Kopiraj link za instalaciju")}
            </button>
          </div>
          {pwa.stage === "installed" && (
            <p className={rowStyles.footnote} role="status">
              {t("Otvori AhiBizz s početnog ekrana.")}
            </p>
          )}
          {manualLink && (
            <RowGroup>
              <div className={rowStyles.field}>
                <label htmlFor="install-link">{t("Link za instalaciju")}</label>
                <input
                  id="install-link"
                  value={manualLink}
                  readOnly
                  onFocus={(event) => event.currentTarget.select()}
                />
              </div>
            </RowGroup>
          )}
        </>
      )}
    </main>
  );
}
