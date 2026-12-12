"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { bosnianForm, msg } from "../../lib/i18n/translate";
import {
  createModerationApi,
  type ModerationRule,
  moderationLimits,
  moderationRuleIds,
  moderationRules,
} from "../../lib/moderation";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import flow from "../ui/flow-screen.module.css";
import { SuccessMark } from "../ui/SuccessMark";
import { moderationErrorText } from "./errors";
import styles from "./report-flow.module.css";

const api = createModerationApi();

/** "Napiši još 1 znak / 3 znaka / 20 znakova." under a description that is too short. */
const missingForms = [
  msg("Napiši još {n} znak."),
  msg("Napiši još {n} znaka."),
  msg("Napiši još {n} znakova."),
] as const;

/**
 * "Prijavi kršenje pravila" (spec section 7, P) as the fifth version draws it (prototype v5,
 * prijava djelatnosti): first the rule the business breaks, then what was seen, then the report
 * sent. Anyone, also a guest, may report. A guest's report carries nothing about the guest; a
 * member's carries the account, which only the administration sees. Nothing is e-mailed.
 */
export function ReportBusiness({ businessId, title }: { businessId: string; title: string }) {
  const t = useT();
  const [step, setStep] = useState<1 | 2>(1);
  const [rule, setRule] = useState<ModerationRule | null>(null);
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [ruleMissing, setRuleMissing] = useState(false);
  const [tried, setTried] = useState(false);
  const [sent, setSent] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const length = Array.from(details.trim()).length;
  const [min, max] = moderationLimits.reportDetails;
  const missing = Math.max(0, min - length);
  const short = tried && missing > 0;
  const profile = `/djelatnosti/${businessId}`;
  // Each step starts at its heading, so a keyboard and a screen reader begin where the eye does.
  function go(next: 1 | 2) {
    setStep(next);
    requestAnimationFrame(() => heading.current?.focus());
  }
  async function send() {
    if (busy || rule === null) return;
    setTried(true);
    if (missing > 0 || length > max) {
      field.current?.focus();
      return;
    }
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
    <main
      id="glavni-sadrzaj"
      className={flow.screen}
      data-design="report-business"
      data-hides-tab-bar=""
    >
      <div className={flow.top}>
        <Link href={profile} className="ui-round" aria-label={t("Zatvori")} prefetch={false}>
          <Icon name="close" />
        </Link>
      </div>
      {!sent && (
        <div
          className={flow.steps}
          role="progressbar"
          aria-valuemin={1}
          aria-valuemax={2}
          aria-valuenow={step}
          aria-label={t("Korak {n} od {m}", { n: step, m: 2 })}
        >
          <span data-on="" />
          <span data-on={step === 2 ? "" : undefined} />
        </div>
      )}
      {sent ? (
        <SuccessMark title={t("Prijava je poslana.")} focusTitle status className={flow.done}>
          {t("Administracija šalje nenajavljenu provjeru.")}{" "}
          {t("Inspektor ne vidi ko je prijavio.")}
        </SuccessMark>
      ) : step === 1 ? (
        <form
          className={styles.step}
          onSubmit={(event) => {
            event.preventDefault();
            if (rule === null) return setRuleMissing(true);
            go(2);
          }}
          id="report-rule"
        >
          <p className={flow.kicker} dir="auto">
            {title}
          </p>
          <h1 ref={heading} tabIndex={-1} className={flow.title}>
            {t("Koje pravilo djelatnost krši?")}
          </h1>
          <p className={flow.lead}>
            <Icon name="lock" aria-hidden="true" />
            <span>{t("Inspektor ne vidi ko je prijavio.")}</span>
          </p>
          <fieldset
            className={styles.rules}
            aria-describedby={ruleMissing ? "report-rule-error" : undefined}
          >
            <legend className={styles.sr}>{t("Koje pravilo")}</legend>
            {moderationRuleIds.map((id) => (
              <label key={id} className={styles.rule}>
                <span>{t(moderationRules[id])}</span>
                <input
                  type="radio"
                  name="rule"
                  value={id}
                  checked={rule === id}
                  onChange={() => {
                    setRule(id);
                    setRuleMissing(false);
                  }}
                />
              </label>
            ))}
          </fieldset>
          {ruleMissing && (
            <p className={styles.error} id="report-rule-error" role="alert">
              {t("Izaberi jedno pravilo.")}
            </p>
          )}
        </form>
      ) : (
        <form
          className={styles.step}
          id="report-details-form"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <h1 ref={heading} tabIndex={-1} className={flow.title}>
            {t("Šta si vidio")}
          </h1>
          <p className={flow.lead}>
            <Icon name="shield" aria-hidden="true" />
            <span>{rule ? t(moderationRules[rule]) : null}</span>
          </p>
          <div className={styles.field}>
            <label htmlFor="report-details">{t("Opis")}</label>
            <textarea
              ref={field}
              id="report-details"
              className="ui-input"
              rows={5}
              maxLength={max}
              value={details}
              disabled={busy}
              onChange={(event) => setDetails(event.target.value)}
              aria-invalid={short || undefined}
              aria-describedby={`report-details-hint${short ? " report-details-error" : ""}`}
            />
            <p className={styles.hint} id="report-details-hint">
              <span>{t("Napiši konkretno: šta, kada i gdje. Najmanje 20 znakova.")}</span>
              <span className={styles.count} dir="ltr">
                {length}/{max}
              </span>
            </p>
            {short && (
              <p className={styles.error} id="report-details-error">
                {t(bosnianForm(missing, ...missingForms), { n: missing })}
              </p>
            )}
          </div>
          <p className={flow.note}>
            <Icon name="info" aria-hidden="true" />
            <span>
              {t(
                "Prijava ide administraciji, koja šalje nenajavljenog inspektora. Inspektor ne vidi ko je prijavio.",
              )}{" "}
              <Link href="/pravila-zajednice">{t("Pravila zajednice")}</Link>
            </span>
          </p>
          {error && (
            <p className={flow.error} role="alert">
              {t(error)}
            </p>
          )}
        </form>
      )}
      <div className={flow.foot}>
        {sent ? (
          <Link href={profile} className={`button button-ink ${flow.full}`} prefetch={false}>
            {t("U redu")}
          </Link>
        ) : step === 1 ? (
          <button
            type="submit"
            form="report-rule"
            className={`button button-ink ${flow.end}`}
            aria-disabled={rule === null || undefined}
          >
            {t("Dalje")}
          </button>
        ) : (
          <>
            <button
              type="button"
              className="button-link"
              disabled={busy}
              onClick={() => {
                go(1);
                setError("");
              }}
            >
              {t("Nazad")}
            </button>
            <button
              type="submit"
              form="report-details-form"
              className={`button button-ink ${flow.end}`}
              disabled={busy}
            >
              {busy ? t("Šaljem…") : t("Pošalji prijavu")}
            </button>
          </>
        )}
      </div>
    </main>
  );
}
