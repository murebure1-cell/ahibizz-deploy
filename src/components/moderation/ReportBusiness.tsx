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
import { Row, RowGroup, rowStyles, ScreenBar } from "../ui/Rows";
import { SuccessMark } from "../ui/SuccessMark";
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
    <main id="glavni-sadrzaj" className={rowStyles.screen} data-design="report-business">
      <ScreenBar
        title={t("Prijavi kršenje pravila")}
        backHref={`/djelatnosti/${businessId}`}
        backLabel={title}
      />
      <RowGroup>
        <Row icon="shop" title={<span dir="auto">{title}</span>} sub={t("Djelatnost")} />
      </RowGroup>
      {sent ? (
        <SuccessMark
          compact
          status
          className={rowStyles.infoCard}
          title={t("Prijava je poslana. Administracija šalje nenajavljenu provjeru.")}
        />
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <RowGroup title={t("Koje pravilo")}>
            <fieldset className={styles.ruleChoice}>
              <legend className={styles.srOnly}>{t("Koje pravilo")}</legend>
              {moderationRuleIds.map((id) => (
                <label key={id} className={rowStyles.row}>
                  <span className={rowStyles.text}>
                    <span className={rowStyles.title}>{t(moderationRules[id])}</span>
                  </span>
                  <input
                    type="radio"
                    name="pravilo"
                    className={rowStyles.radio}
                    checked={rule === id}
                    onChange={() => setRule(id)}
                  />
                </label>
              ))}
            </fieldset>
          </RowGroup>
          <RowGroup>
            <div className={rowStyles.field}>
              <label htmlFor="report-details">{t("Šta je zatečeno")}</label>
              <textarea
                id="report-details"
                rows={4}
                maxLength={max}
                value={details}
                onChange={(event) => setDetails(event.target.value)}
              />
            </div>
          </RowGroup>
          <p className={rowStyles.footnote}>
            {t("Napiši konkretno: šta, kada i gdje. Najmanje 20 znakova.")} ({length}/{max})
          </p>
          {error && (
            <p className={`${rowStyles.footnote} ${styles.alert}`} role="alert">
              {t(error)}
            </p>
          )}
          <div className={rowStyles.actions}>
            <button type="submit" className="button button-primary" disabled={!ready}>
              {busy ? t("Šaljem…") : t("Pošalji prijavu")}
            </button>
          </div>
        </form>
      )}
      <p className={rowStyles.footnote}>
        {t(
          "Prijava ide administraciji, koja šalje nenajavljenog inspektora. Inspektor ne vidi ko je prijavio.",
        )}{" "}
        <Link href="/pravila-zajednice">{t("Pravila zajednice")}</Link>
      </p>
    </main>
  );
}
