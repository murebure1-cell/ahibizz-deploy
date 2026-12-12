"use client";

import Link from "next/link";
import { useState } from "react";
import {
  createModerationApi,
  type ModerationRule,
  moderationLimits,
  moderationRuleIds,
  moderationRules,
} from "../../lib/moderation";
import { useT } from "../i18n/LocaleProvider";
import support from "../support/resources.module.css";
import { moderationErrorText } from "./errors";
import styles from "./moderation.module.css";

const api = createModerationApi();

/**
 * "Prijavi kršenje pravila" (spec section 7, P): anyone, also a guest, names the rule and says
 * what was seen. A guest's report carries nothing about the guest; a member's carries the
 * account, which only the administration sees. Nothing is e-mailed.
 */
export function ReportBusiness({ businessId, title }: { businessId: string; title: string }) {
  const t = useT();
  const [rule, setRule] = useState<ModerationRule | null>(null);
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const length = Array.from(details.trim()).length;
  const [min, max] = moderationLimits.reportDetails;
  const ready = rule !== null && length >= min && length <= max && !busy;
  async function send() {
    if (!ready || rule === null) return;
    setBusy(true);
    setError("");
    try {
      if (await api.report({ businessId, rule, details: details.trim() })) setSent(true);
      else setError(moderationErrorText(null));
    } catch (failure) {
      setError(moderationErrorText(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main id="glavni-sadrzaj" className={support.page} data-design="report-business">
      <Link href={`/djelatnosti/${businessId}`}>{t("Nazad na profil")}</Link>
      <h1>{t("Prijavi kršenje pravila")}</h1>
      <p dir="auto">
        <b>{title}</b>
      </p>
      {sent ? (
        <p className={support.confirmed} role="status">
          {t("Prijava je poslana. Administracija šalje nenajavljenu provjeru.")}
        </p>
      ) : (
        <form
          className={styles.report}
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <fieldset className={styles.field}>
            <legend>{t("Koje pravilo")}</legend>
            <div className={styles.chips}>
              {moderationRuleIds.map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={rule === id}
                  onClick={() => setRule(id)}
                >
                  {t(moderationRules[id])}
                </button>
              ))}
            </div>
          </fieldset>
          <div className={styles.field}>
            <label htmlFor="report-details">{t("Šta si vidio")}</label>
            <textarea
              id="report-details"
              rows={5}
              maxLength={max}
              value={details}
              onChange={(event) => setDetails(event.target.value)}
            />
            <small>
              {t("Napiši konkretno: šta, kada i gdje. Najmanje 20 znakova.")} ({length}/{max})
            </small>
          </div>
          {error && (
            <p className={styles.alert} role="alert">
              {t(error)}
            </p>
          )}
          <button type="submit" className={styles.button} data-kind="main" disabled={!ready}>
            {busy ? t("Šaljem…") : t("Pošalji prijavu")}
          </button>
        </form>
      )}
      <p>
        {t(
          "Prijava ide administraciji, koja šalje nenajavljenog inspektora. Inspektor ne vidi ko je prijavio.",
        )}{" "}
        <Link href="/pravila-zajednice">{t("Pravila zajednice")}</Link>
      </p>
    </main>
  );
}
