"use client";

import Link from "next/link";
import { type FormEvent, useId, useState } from "react";
import styles from "../auth/auth.module.css";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { WebIcon } from "../landing/web-icons";

/**
 * Signing in to the administration account (prototype "Web i ulaz", ?administracija=1): the same
 * window as the ordinary sign-in, with "Poseban nalog" over its heading, the name and password
 * joined, the note that actions are recorded under the administration's name and the way back
 * to the personal profile. On a device where a personal account is already signed in, this adds
 * the administration beside it (Prebaci nalog).
 */
export function AdminSignIn({ available }: { available: boolean }) {
  const { t } = useI18n();
  const fieldId = useId();
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !available) return;
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/sign-in/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: String(fields.get("email") || "").trim(),
          password: String(fields.get("password") || ""),
          rememberMe: true,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.ok !== true) {
        setError(
          response.status === 429
            ? t("Previše pokušaja. Sačekaj minut pa pokušaj ponovo.")
            : response.status === 503
              ? t("Prijave trenutno nisu dostupne. Pokušaj kasnije.")
              : t("Ime ili lozinka nisu tačni."),
        );
        return;
      }
      window.location.assign("/administracija");
    } catch {
      setError(t("Prijave trenutno nisu dostupne. Pokušaj kasnije."));
    } finally {
      setBusy(false);
    }
  }
  const disabled = !available || busy;
  return (
    <main id="glavni-sadrzaj" className={styles.page}>
      <section className={styles.card} aria-labelledby="admin-heading" data-design="auth-form">
        <div className={styles.bar}>
          <span />
          <h1 className={styles.barTitle}>{t("AhiBizz administracija")}</h1>
          <span />
        </div>
        <div className={styles.body}>
          <span className={styles.pill} data-tone="accent">
            <WebIcon name="shield" />
            {t("Poseban nalog")}
          </span>
          <h2 id="admin-heading" className={styles.title}>
            {t("AhiBizz administracija")}
          </h2>
          <p className={styles.intro}>
            {t(
              "Za odobravanje, objave i sve odluke o platformi. Tvoj lični profil ostaje lični, kao kod svih ostalih.",
            )}
          </p>
          <form className={styles.form} onSubmit={(event) => void submit(event)}>
            {error && (
              <p className={styles.notice} data-tone="error" role="alert">
                <Icon name="warning" />
                <span>{error}</span>
              </p>
            )}
            {!available && (
              <p className={styles.notice} role="status">
                <Icon name="info" />
                <span>{t("Prijave trenutno nisu dostupne. Pokušaj kasnije.")}</span>
              </p>
            )}
            <div className={styles.joined}>
              <div className={styles.field}>
                <input
                  id={`${fieldId}-email`}
                  name="email"
                  type="text"
                  placeholder=" "
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  dir="ltr"
                  defaultValue="administrator"
                  enterKeyHint="next"
                  required
                  maxLength={254}
                  disabled={disabled}
                />
                <label className={styles.fieldLabel} htmlFor={`${fieldId}-email`}>
                  {t("Email ili ime administracije")}
                </label>
              </div>
              <div className={styles.field} data-with-button="">
                <input
                  id={`${fieldId}-password`}
                  name="password"
                  type={visible ? "text" : "password"}
                  placeholder=" "
                  autoComplete="current-password"
                  enterKeyHint="go"
                  required
                  maxLength={128}
                  disabled={disabled}
                />
                <label className={styles.fieldLabel} htmlFor={`${fieldId}-password`}>
                  {t("Lozinka")}
                </label>
                <button
                  type="button"
                  className={styles.fieldButton}
                  aria-controls={`${fieldId}-password`}
                  aria-pressed={visible}
                  onClick={() => setVisible((value) => !value)}
                  disabled={disabled}
                >
                  {visible ? t("Sakrij") : t("Prikaži")}
                </button>
              </div>
            </div>
            <p className={styles.notice} role="note">
              <Icon name="info" />
              <span>
                {t(
                  "Sve radnje se bilježe kao „AhiBizz administracija“, ne pod tvojim ličnim imenom.",
                )}
              </span>
            </p>
            <button
              type="submit"
              className={`button button-primary button-block ${styles.submit}`}
              disabled={disabled}
              aria-busy={busy || undefined}
            >
              {busy ? (
                <>
                  <span className={styles.dots} aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </span>
                  <span className={styles.hidden}>{t("Trenutak…")}</span>
                </>
              ) : (
                t("Prijavi se u administraciju")
              )}
            </button>
          </form>
          <p className={styles.foot}>
            <Link href="/nalog" className={styles.link} prefetch={false}>
              {t("Na lični profil")}
            </Link>
          </p>
        </div>
      </section>
    </main>
  );
}
