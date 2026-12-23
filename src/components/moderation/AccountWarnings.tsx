"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { adminBusinessPath, memberCardPath } from "../../lib/admin-navigation";
import { accountDate } from "../../lib/display-date";
import {
  type AccountWarnings as Account,
  createModerationAdminApi,
  moderationLimits,
  moderationPaths,
  moderationRules,
  newWarningPath,
  warningLimit,
  warningSources,
} from "../../lib/moderation";
import { AdminScreen } from "../admin/AdminScreen";
import { CaseHead, caseStyles } from "../admin/CaseCard";
import { PanelLight, panel } from "../ui/Panel";
import { Sheet } from "../ui/Sheet";
import { idempotencyKey, moderationErrorText } from "./errors";

const api = createModerationAdminApi();

const approvalLabels = {
  approved: "Nalog je aktivan",
  suspended: "Nalog je suspendovan",
  pending: "Nalog čeka odobrenje",
} as const;

/**
 * Each business of one account with its count to three, the warnings themselves, a way to give
 * the next one, and the separate, manual suspension of the whole account with a reason the
 * person reads in the e-mail.
 */
export function AccountWarnings({ account }: { account: Account }) {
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
  return (
    <AdminScreen
      title={account.name}
      lead={approvalLabels[account.approval]}
      back={{ href: moderationPaths.queue, label: "Opomene" }}
      tools={
        <Link className={panel.quiet} href={memberCardPath(account.id)} prefetch={false}>
          Kartica člana
        </Link>
      }
      design="account-warnings"
    >
      {done && (
        <p className={panel.done} role="status">
          Nalog je suspendovan. Vlasnik dobija email s razlogom.
        </p>
      )}
      {!account.businesses.length && (
        <div className={panel.list}>
          <p className={panel.empty}>Nalog nema djelatnosti.</p>
        </div>
      )}
      {account.businesses.map((business) => (
        <article key={business.id} className={panel.card}>
          <CaseHead
            title={business.title}
            sub={[
              business.city,
              business.count ? `${business.count} od ${warningLimit}` : "bez opomena",
            ]
              .filter(Boolean)
              .join(" · ")}
            href={adminBusinessPath(business.id)}
            link="Otvori djelatnost"
          />
          {business.warnings.map((warning) => (
            <blockquote key={warning.id} className={caseStyles.quote}>
              <p>
                {[
                  `Opomena ${warning.sequence} od ${warningLimit}`,
                  moderationRules[warning.rule],
                  warningSources[warning.source],
                  accountDate(warning.issuedAt),
                ].join(" · ")}
              </p>
              <p dir="auto">{warning.finding}</p>
            </blockquote>
          ))}
          <div className={caseStyles.actions}>
            {business.suspended ? (
              <PanelLight tone="danger">Suspendovana</PanelLight>
            ) : (
              <Link
                className={business.count ? panel.danger : panel.quiet}
                href={newWarningPath(business.id)}
                prefetch={false}
              >
                Daj opomenu
              </Link>
            )}
          </div>
        </article>
      ))}
      <p className={panel.note}>
        Opomene se broje za svaku djelatnost posebno. Treća opomena suspenduje tu djelatnost; nalog
        i ostale djelatnosti ostaju.
      </p>
      {account.approval === "approved" && (
        <section className={panel.card}>
          <div className={caseStyles.words}>
            <h3>Cijeli nalog</h3>
            <p>
              Ako se kršenje nastavi i poslije suspenzije djelatnosti, administracija suspenduje
              cijeli nalog.
            </p>
          </div>
          <div className={caseStyles.actions}>
            <button
              type="button"
              className={panel.danger}
              onClick={() => {
                key.current = idempotencyKey();
                setReason("");
                setError("");
                setSuspending(true);
              }}
            >
              Suspenduj cijeli nalog
            </button>
          </div>
        </section>
      )}
      <Sheet
        open={suspending}
        onClose={() => setSuspending(false)}
        title="Suspenduj cijeli nalog"
        closeLabel="Zatvori"
      >
        <form
          className={caseStyles.form}
          onSubmit={(event) => {
            event.preventDefault();
            void suspend();
          }}
        >
          <p className={panel.lead}>
            {account.name} se ne može prijaviti, a sve djelatnosti naloga nestaju iz pretrage.
            Vlasnik odmah dobija email s razlogom.
          </p>
          <label className={panel.field}>
            <span>Razlog koji vlasnik vidi, najmanje 10 znakova</span>
            <textarea
              className={panel.input}
              rows={4}
              required
              maxLength={moderationLimits.reason[1]}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          {error && (
            <p className={panel.error} role="alert">
              {error}
            </p>
          )}
          <div className={caseStyles.actions}>
            <button type="submit" className={panel.danger} disabled={!ready}>
              {busy ? "Čuvam…" : "Suspenduj nalog"}
            </button>
            <button type="button" className={panel.quiet} onClick={() => setSuspending(false)}>
              Odustani
            </button>
          </div>
        </form>
      </Sheet>
    </AdminScreen>
  );
}
