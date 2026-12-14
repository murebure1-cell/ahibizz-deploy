"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { localDate } from "../../lib/display-date";
import { msg } from "../../lib/i18n/translate";
import {
  type AccountWarnings as Account,
  type AccountWarning,
  createModerationAdminApi,
  moderationLimits,
  moderationPaths,
  moderationRules,
  newWarningPath,
  warningSources,
} from "../../lib/moderation";
import { type PackageId, packageName } from "../../lib/packages";
import { AdminScreen, Avatar, Empty, Facts, Note, SidePanel, State } from "../admin/AdminKit";
import kit from "../admin/kit.module.css";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { Sheet } from "../ui/Sheet";
import { idempotencyKey, moderationErrorText } from "./errors";
import styles from "./moderation.module.css";
import look from "./warnings.module.css";

const api = createModerationAdminApi();

const approvalLabels = {
  approved: msg("Nalog aktivan"),
  suspended: msg("Nalog suspendovan"),
  pending: msg("Nalog čeka odobrenje"),
} as const;

/**
 * The account's membership as the administration reads it (owner, 2026-12-11): gold only for
 * the word Business; an account the memberships do not limit says so.
 */
export function MembershipName({ membership }: { membership: PackageId | null }) {
  const { t } = useI18n();
  if (membership === null) return <span>{t("Bez ograničenja")}</span>;
  return (
    <span className={membership === "business" ? kit.business : undefined}>
      {packageName(membership)}
    </span>
  );
}

/** The evidence photos of one warning, for the administration only; an unreadable one is left out. */
function WarningEvidence({ warning }: { warning: AccountWarning }) {
  const { t } = useI18n();
  const [missing, setMissing] = useState<number[]>([]);
  const slots = warning.images.filter((slot) => !missing.includes(slot));
  if (!slots.length) return <p className={kit.quiet}>{t("Bez slika.")}</p>;
  return (
    <div className={styles.gallery}>
      {slots.map((slot) => (
        // biome-ignore lint/performance/noImgElement: a private, uncached evidence photo
        <img
          key={slot}
          src={api.imagePath("warning", warning.id, slot)}
          alt={t("Fotografija {count}", { count: slot })}
          onError={() => setMissing((current) => [...current, slot])}
        />
      ))}
    </div>
  );
}

/** Three dots, as many full as the business has warnings (prototype "tri"). */
export function WarningDots({ count, suspended }: { count: number; suspended: boolean }) {
  return (
    <span className={look.dots} data-suspended={suspended ? "" : undefined} aria-hidden="true">
      {[0, 1, 2].map((index) => (
        <i key={index} data-full={index < count ? "" : undefined} />
      ))}
    </span>
  );
}

/**
 * Screen 1 (prototype v5 "opomene/nalog"): each business of one account with its count to
 * three, the warnings themselves, a way to give the next one, and the separate, manual
 * suspension of the whole account with a reason the person reads in the e-mail. One warning
 * opens beside the list ("opomene/opomena"), also when the address names it (`?opomena=`).
 */
export function AccountWarnings({ account }: { account: Account }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const params = useSearchParams();
  const [shown, setShown] = useState<string | null>(params?.get("opomena") ?? null);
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
  const shownIndex = warnings.findIndex((warning) => warning.id === shown);
  const open = shownIndex >= 0 ? warnings[shownIndex] : null;
  return (
    <AdminScreen
      title={<bdi>{account.name}</bdi>}
      description={
        <span className={look.accountFacts}>
          <bdi>{account.email}</bdi>
          <span aria-hidden="true">·</span>
          <MembershipName membership={account.membership} />
          <State
            tone={
              account.approval === "suspended"
                ? "error"
                : account.approval === "pending"
                  ? "wait"
                  : "ok"
            }
          >
            {t(approvalLabels[account.approval])}
          </State>
        </span>
      }
      backHref={moderationPaths.queue}
      backLabel={t("Nazad na opomene")}
      design="account-warnings"
      detail
    >
      {done && (
        <Note tone="ok" icon="check" role="status">
          {t("Nalog je suspendovan. Vlasnik dobija email s razlogom.")}
        </Note>
      )}
      <section className={look.section} aria-labelledby="po-djelatnostima">
        <h2 id="po-djelatnostima">{t("Opomene po djelatnostima")}</h2>
        {account.businesses.length ? (
          <div className={look.board}>
            {account.businesses.map((business) => (
              <div key={business.id} className={look.business}>
                <div className={look.businessHead}>
                  <span className={look.who}>
                    <Avatar name={business.title} />
                    <span className={kit.whoText}>
                      <b dir="auto">{business.title}</b>
                      {business.city && <span dir="auto">{business.city}</span>}
                    </span>
                  </span>
                  <span className={look.count}>
                    <WarningDots count={business.count} suspended={business.suspended} />
                    <span className={kit.quiet}>
                      {t("{count} od 3", { count: business.count })}
                    </span>
                    {business.suspended && <State tone="error">{t("Suspendovana")}</State>}
                  </span>
                </div>
                {business.warnings.length ? (
                  <ul className={look.rows}>
                    {business.warnings.map((warning) => (
                      <li key={warning.id} aria-current={warning.id === shown ? "true" : undefined}>
                        <span className={look.mark} aria-hidden="true">
                          <Icon name="shield" />
                        </span>
                        <span className={kit.whoText}>
                          <b>{t("Opomena {count} od 3", { count: warning.sequence })}</b>
                          <span>
                            {t(moderationRules[warning.rule])},{" "}
                            {localDate(warning.issuedAt, locale)}
                          </span>
                        </span>
                        <button
                          type="button"
                          className="button button-small"
                          aria-label={t("Pogledaj: {naziv}", {
                            naziv: t("Opomena {count} od 3", { count: warning.sequence }),
                          })}
                          onClick={() => setShown(warning.id)}
                        >
                          {t("Pogledaj")}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={`${kit.quiet} ${look.none}`}>{t("Bez opomena.")}</p>
                )}
                {!business.suspended && (
                  <Link
                    className={`button button-small ${look.add}`}
                    href={newWarningPath(business.id)}
                    prefetch={false}
                  >
                    <Icon name="plus" />
                    {t("Nova opomena za {naziv}", { naziv: business.title })}
                  </Link>
                )}
              </div>
            ))}
          </div>
        ) : (
          <Empty icon="shop" heading="h3" title={t("Nalog nema djelatnosti.")} />
        )}
        <p className={`${kit.quiet} ${look.rule}`}>
          {t(
            "Opomene se broje za svaku djelatnost posebno. Treća opomena suspenduje tu djelatnost; nalog i ostale djelatnosti ostaju.",
          )}
        </p>
      </section>
      {account.approval === "approved" && (
        <section className={look.section} aria-labelledby="whole-account">
          <h2 id="whole-account">{t("Cijeli nalog")}</h2>
          <div className={look.whole}>
            <p>
              {t(
                "Ako se kršenje nastavi i poslije suspenzije djelatnosti, administracija suspenduje cijeli nalog.",
              )}
            </p>
            <div>
              <button
                type="button"
                className={`button ${kit.dangerOutline}`}
                onClick={() => {
                  key.current = idempotencyKey();
                  setReason("");
                  setError("");
                  setSuspending(true);
                }}
              >
                {t("Suspenduj cijeli nalog")}
              </button>
            </div>
          </div>
        </section>
      )}
      <SidePanel
        open={open !== null}
        label={t("Opomena")}
        onClose={() => setShown(null)}
        onPrevious={shownIndex > 0 ? () => setShown(warnings[shownIndex - 1]?.id ?? null) : null}
        onNext={
          shownIndex >= 0 && shownIndex < warnings.length - 1
            ? () => setShown(warnings[shownIndex + 1]?.id ?? null)
            : null
        }
        footer={
          open && !open.business.suspended ? (
            <Link
              className="button button-ink"
              href={newWarningPath(open.business.id)}
              prefetch={false}
            >
              <Icon name="plus" />
              {t("Nova opomena za {naziv}", { naziv: open.business.title })}
            </Link>
          ) : undefined
        }
      >
        {open && (
          <div className={look.panel}>
            <WarningDots count={open.sequence} suspended={open.business.suspended} />
            <h2>{t("Opomena {count} od 3", { count: open.sequence })}</h2>
            <p className={kit.quiet} dir="auto">
              {open.business.title}
            </p>
            <Facts
              rows={[
                [t("Djelatnost"), <bdi key="d">{open.business.title}</bdi>],
                [t("Pravilo"), t(moderationRules[open.rule])],
                [t("Ko je utvrdio"), t(warningSources[open.source])],
                [t("Datum"), localDate(open.issuedAt, locale)],
              ]}
            />
            <h3>{t("Šta je utvrđeno")}</h3>
            <p className={kit.quote} dir="auto">
              {open.finding}
            </p>
            <h3>{t("Dokaz")}</h3>
            <WarningEvidence key={open.id} warning={open} />
            <Note>{t("Vlasnik je dobio email s ovim razlogom kad je opomena data.")}</Note>
          </div>
        )}
      </SidePanel>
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
          <label className={kit.field} htmlFor="suspension-reason">
            <span className={kit.fieldLabel}>{t("Razlog koji vlasnik vidi")}</span>
            <textarea
              id="suspension-reason"
              className={`${kit.input} ${look.reason}`}
              rows={4}
              required
              maxLength={moderationLimits.reason[1]}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
            <small className={kit.quiet}>{t("Najmanje 10 znakova.")}</small>
          </label>
          {error && (
            <Note tone="error" icon="warning" role="alert">
              {t(error)}
            </Note>
          )}
          <div className={styles.sheetActions}>
            <button type="submit" className="button button-danger" disabled={!ready}>
              {busy ? t("Spremanje…") : t("Suspenduj nalog")}
            </button>
            <button type="button" className="button" onClick={() => setSuspending(false)}>
              {t("Odustani")}
            </button>
          </div>
        </form>
      </Sheet>
    </AdminScreen>
  );
}
