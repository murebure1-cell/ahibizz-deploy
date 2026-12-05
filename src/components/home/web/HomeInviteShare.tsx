"use client";

import { type ReactNode, useState } from "react";
import { Icon } from "../../Icon";
import { useT } from "../../i18n/LocaleProvider";
import styles from "./web-home.module.css";

/**
 * "Pozovi djelatnost": the device's own sharing with the link to registration, or the link
 * copied when the device has none. AhiBizz sends nothing itself: no e-mail, no message.
 */
export function HomeInviteShare({ link, children }: { link: string | null; children?: ReactNode }) {
  const t = useT();
  const [status, setStatus] = useState<"copied" | "manual" | null>(null);
  const [shown, setShown] = useState("");

  async function share() {
    const url = link ?? `${window.location.origin}/registracija`;
    const text = t("Pridruži se AhiBizzu: objavi svoju djelatnost i neka te nađu.");
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: "AhiBizz", text, url });
        setStatus(null);
        return;
      } catch (error) {
        // Closing the sheet is the person's answer; anything else falls back to copying.
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setStatus("copied");
    } catch {
      setShown(url);
      setStatus("manual");
    }
  }

  return (
    <>
      <div className={styles.actions}>
        <button type="button" className={styles.button} onClick={() => void share()}>
          <Icon name="share" />
          {t("Pozovi djelatnost")}
        </button>
        {children}
      </div>
      {status && (
        <p className={styles.shareStatus} role="status">
          {status === "copied" ? (
            t("Link je kopiran. Pošalji ga djelatnosti koju poznaješ.")
          ) : (
            <label>
              {t("Kopiraj link i pošalji ga djelatnosti:")}
              <input
                className={styles.shareField}
                readOnly
                value={shown}
                onFocus={(event) => event.currentTarget.select()}
              />
            </label>
          )}
        </p>
      )}
    </>
  );
}
