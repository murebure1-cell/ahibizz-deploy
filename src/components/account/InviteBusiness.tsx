"use client";

import { useEffect, useState } from "react";
import { invitationLink } from "../../lib/home-web";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import styles from "./invite.module.css";

/**
 * The link to registration with the two ways to pass it on: the device's own sharing, where it
 * has one, and copying. AhiBizz sends nothing itself: no e-mail, no message.
 */
export function InviteBusiness() {
  const t = useT();
  const [link, setLink] = useState("");
  const [shares, setShares] = useState(false);
  const [status, setStatus] = useState<"copied" | "manual" | null>(null);
  useEffect(() => {
    setLink(invitationLink(window.location.origin));
    setShares(typeof navigator.share === "function");
  }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setStatus("copied");
    } catch {
      setStatus("manual");
    }
  }
  async function share() {
    try {
      await navigator.share({
        title: "AhiBizz",
        text: t("Pridruži se AhiBizzu: objavi svoju djelatnost i neka te nađu."),
        url: link,
      });
      setStatus(null);
    } catch (error) {
      // Closing the device's sheet is the person's answer; anything else falls back to copying.
      if (error instanceof DOMException && error.name === "AbortError") return;
      await copy();
    }
  }

  return (
    <section className={styles.invite} aria-label={t("Link za registraciju")}>
      <label className={styles.field}>
        <span>{t("Link za registraciju")}</span>
        <input
          className="ui-input"
          readOnly
          dir="ltr"
          value={link}
          onFocus={(event) => event.currentTarget.select()}
        />
      </label>
      <div className={styles.actions}>
        {shares && (
          <button
            type="button"
            className="button button-primary"
            disabled={!link}
            onClick={() => void share()}
          >
            <Icon name="share" />
            {t("Podijeli")}
          </button>
        )}
        <button
          type="button"
          className={shares ? "button button-soft" : "button button-primary"}
          disabled={!link}
          onClick={() => void copy()}
        >
          {t("Kopiraj link")}
        </button>
      </div>
      <p className={styles.status} role="status">
        {status === "copied"
          ? t("Link je kopiran. Pošalji ga djelatnosti koju poznaješ.")
          : status === "manual"
            ? t("Označi link u polju iznad i kopiraj ga.")
            : ""}
      </p>
    </section>
  );
}
