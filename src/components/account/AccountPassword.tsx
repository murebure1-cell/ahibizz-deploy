"use client";

import Link from "next/link";
import { type FormEvent, useRef, useState } from "react";
import { msg } from "../../lib/i18n/translate";
import { useT } from "../i18n/LocaleProvider";
import { rowStyles } from "../ui/Rows";
import styles from "./logins.module.css";

const errors: Record<string, string> = {
  INVALID_CURRENT_PASSWORD: msg("Trenutna lozinka nije tačna."),
  INVALID_PASSWORD_LENGTH: msg("Nova lozinka treba imati od 12 do 128 znakova."),
  PASSWORD_UNCHANGED: msg("Izaberi lozinku koja se razlikuje od trenutne."),
  TOO_MANY_REQUESTS: msg("Previše pokušaja. Pokušaj ponovo za minutu."),
};

/** The password change form, on its own screen under Postavke. */
export function PasswordForm({ accountId, email }: { accountId: string; email: string }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const submitting = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const currentPassword = fields.get("currentPassword");
    const newPassword = fields.get("newPassword");
    setNotice("");
    setError("");
    if (newPassword !== fields.get("confirmPassword")) {
      setError(t("Unesene nove lozinke se razlikuju."));
      const confirm = form.elements.namedItem("confirmPassword");
      if (confirm instanceof HTMLInputElement) confirm.focus();
      return;
    }
    submitting.current = true;
    setBusy(true);
    try {
      const response = await fetch("/api/account/password", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "X-AhiBizz-Account-ID": accountId },
        credentials: "same-origin",
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const result = await response.json();
      if (!response.ok || result?.ok !== true) {
        setError(
          response.status === 401 || response.status === 403
            ? t("Za promjenu lozinke prijavi se ponovo.")
            : t(errors[result?.code] ?? msg("Promjena nije potvrđena. Pokušaj kasnije.")),
        );
        return;
      }
      form.reset();
      setNotice(t("Lozinka je promijenjena. Na drugim uređajima prijavi se novom lozinkom."));
    } catch {
      setError(t("Promjena nije potvrđena. Provjeri vezu ili zatraži link za novu lozinku."));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  return (
    <div data-screen="">
      {/* The fields in one grouped card, the label small above each, as drawn ("lozinka"). */}
      <form method="post" action="/api/account/password" onSubmit={submit} aria-busy={busy}>
        <input type="hidden" name="username" autoComplete="username" value={email} />
        <div className={rowStyles.group}>
          <div className={rowStyles.card}>
            <label className={rowStyles.field}>
              <span>{t("Trenutna lozinka")}</span>
              <input
                type="password"
                name="currentPassword"
                autoComplete="current-password"
                required
                maxLength={128}
                disabled={busy}
              />
            </label>
            <label className={rowStyles.field}>
              <span>{t("Nova lozinka")}</span>
              <input
                type="password"
                name="newPassword"
                autoComplete="new-password"
                required
                minLength={12}
                maxLength={128}
                aria-describedby="password-length"
                disabled={busy}
              />
            </label>
            <label className={rowStyles.field}>
              <span>{t("Potvrdi novu lozinku")}</span>
              <input
                type="password"
                name="confirmPassword"
                autoComplete="new-password"
                required
                minLength={12}
                maxLength={128}
                disabled={busy}
              />
            </label>
          </div>
        </div>
        <p id="password-length" className={rowStyles.footnote}>
          {t("Najmanje 12 znakova.")}
        </p>
        {error && (
          <p role="alert" className={styles.feedback} data-kind="error">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className={styles.feedback}>
            {notice}
          </p>
        )}
        <div className={rowStyles.actions}>
          <button type="submit" className="button button-primary" disabled={busy}>
            {busy ? t("Spremam…") : t("Sačuvaj novu lozinku")}
          </button>
        </div>
        <p className={`${rowStyles.footnote} ${styles.forgot}`}>
          <Link href="/zaboravljena-lozinka">{t("Ne sjećaš se trenutne?")}</Link>
        </p>
      </form>
    </div>
  );
}
