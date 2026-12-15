"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { localDate } from "../../lib/display-date";
import { msg } from "../../lib/i18n/translate";
import {
  type AccountWarnings as Account,
  createModerationAdminApi,
  moderationLimits,
  moderationPaths,
  moderationRules,
  newWarningPath,
  warningSources,
} from "../../lib/moderation";
import investor from "../admin/investor-applications.module.css";
import { useI18n } from "../i18n/LocaleProvider";
import { Row, RowGroup, RowPill, rowStyles, ScreenBar } from "../ui/Rows";
import { Sheet } from "../ui/Sheet";
import { idempotencyKey, moderationErrorText } from "./errors";
import styles from "./moderation.module.css";

const api = createModerationAdminApi();

const approvalLabels = {
  approved: msg("Nalog aktivan"),
  suspended: msg("Nalog suspendovan"),
  pending: msg("Nalog čeka odobrenje"),
} as const;

/**
 * Screen 1 ("Opomene po djelatnostima"): each business of one account with its count to three,
 * the warnings themselves, a way to give the next one, and the separate, manual suspension of
 * the whole account with a reason the person reads in the e-mail.
 */
export function AccountWarnings({ account }: { account: Account }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [suspending, setSuspending] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const key = useRef("");
  const length = Array.from(reason.trim()).length;
  const ready =
    length >= moderationLimits.reason[0] && length <= moderationLimits.reason[1] && !busy;
  async function suspend() {
    if (!ready) return;
    setBusy(true);
    setError("");
    try {
      await api.suspendAccount(account.id, reason.trim(), key.current, account.operatorId);
      setSuspending(false);
      setDone(true);
      router.refresh();
    } catch (failure) {
      setError(moderationErrorText(failure));
    } finally {
      setBusy(false);
    }
  }
  const warnings = account.businesses.flatMap((business) =>
    business.warnings.map((warning) => ({ ...warning, business })),
  );
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen} data-design="account-warnings">
      <ScreenBar
        title={t("Nalog")}
        backHref={moderationPaths.queue}
        backLabel={t("Nalazi i prijave")}
      />
      <div className={styles.who}>
        <span className={styles.avatar} aria-hidden="true">
          {account.initials}
        </span>
        <div>
          <strong dir="auto">{account.name}</strong>
          <span data-tone={account.approval === "suspended" ? "danger" : undefined}>
            {t(approvalLabels[account.approval])}
          </span>
        </div>
      </div>
      {done && (
        <p className={investor.notice} role="status">
          {t("Nalog je suspendovan. Vlasnik dobija email s razlogom.")}
        </p>
      )}
      <RowGroup title={t("Opomene po djelatnostima")} stagger>
        {account.businesses.length ? (
          account.businesses.map((business) => (
            <Row
              key={business.id}
              icon="shop"
              title={<span dir="auto">{business.title}</span>}
              sub={
                <>
                  {business.city && (
                    <>
                      <bdi>{business.city}</bdi>
                      {" · "}
                    </>
                  )}
                  {business.suspended
                    ? t("suspendovana")
                    : business.count
                      ? t("{count} od 3", { count: business.count })
                      : t("bez opomena")}
                </>
              }
              end={
                business.suspended ? (
                  <RowPill kind="off">{t("Suspendovana")}</RowPill>
                ) : (
                  <Link
                    className={styles.button}
                    data-kind={business.count ? "danger" : undefined}
                    href={newWarningPath(business.id)}
                    prefetch={false}
                  >
                    {t("Daj opomenu")}
                  </Link>
                )
              }
            />
          ))
        ) : (
          <Row title={t("Nalog nema djelatnosti.")} />
        )}
      </RowGroup>
      <p className={styles.note}>
        {t(
          "Opomene se broje za svaku djelatnost posebno. Treća opomena suspenduje tu djelatnost; nalog i ostale djelatnosti ostaju.",
        )}
      </p>
      {warnings.length > 0 && (
        <RowGroup title={t("Opomene")} stagger>
          {warnings.map((warning) => (
            <Row
              key={warning.id}
              title={
                <>
                  <span dir="auto">{warning.business.title}</span>
                  {" · "}
                  {t("Opomena {count} od 3", { count: warning.sequence })}
                </>
              }
              sub={
                <>
                  <b>{t(moderationRules[warning.rule])}.</b> <bdi>{warning.finding}</bdi>
                  {" · "}
                  {t(warningSources[warning.source])}
                </>
              }
              value={localDate(warning.issuedAt, locale)}
            />
          ))}
        </RowGroup>
      )}
      {account.approval === "approved" && (
        <section className={styles.dangerCard} aria-labelledby="whole-account">
          <h2 id="whole-account">{t("Cijeli nalog")}</h2>
          <p>
            {t(
              "Ako se kršenje nastavi i poslije suspenzije djelatnosti, administracija suspenduje cijeli nalog.",
            )}
          </p>
          <button
            type="button"
            className={styles.button}
            data-kind="danger"
            onClick={() => {
              key.current = idempotencyKey();
              setReason("");
              setError("");
              setSuspending(true);
            }}
          >
            {t("Suspenduj cijeli nalog")}
          </button>
        </section>
      )}
      <Sheet
        open={suspending}
        onClose={() => setSuspending(false)}
        title={t("Suspenduj cijeli nalog")}
        closeLabel={t("Zatvori")}
      >
        <form
          className={styles.sheetForm}
          onSubmit={(event) => {
            event.preventDefault();
            void suspend();
          }}
        >
          <p className={styles.sheetText}>
            {t(
              "{name} se ne može prijaviti, a sve djelatnosti naloga nestaju iz pretrage. Vlasnik odmah dobija email s razlogom.",
              { name: account.name },
            )}
          </p>
          <div className={styles.field}>
            <label htmlFor="suspension-reason">{t("Razlog koji vlasnik vidi")}</label>
            <textarea
              id="suspension-reason"
              rows={4}
              required
              maxLength={moderationLimits.reason[1]}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
            <small>{t("Najmanje 10 znakova.")}</small>
          </div>
          {error && (
            <p className={styles.alert} role="alert">
              {t(error)}
            </p>
          )}
          <div className={styles.sheetActions}>
            <button
              type="submit"
              className={`${styles.button} ${styles.wide}`}
              data-kind="strong-danger"
              disabled={!ready}
            >
              {busy ? t("Spremanje…") : t("Suspenduj nalog")}
            </button>
            <button
              type="button"
              className={`${styles.button} ${styles.wide}`}
              onClick={() => setSuspending(false)}
            >
              {t("Odustani")}
            </button>
          </div>
        </form>
      </Sheet>
    </main>
  );
}
