"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { adminSectionPath } from "../../lib/admin-navigation";
import { localDate } from "../../lib/display-date";
import { msg } from "../../lib/i18n/translate";
import { findingKinds } from "../../lib/moderation";
import {
  createReviewReportsAdminApi,
  type ReviewReportItem,
  type ReviewReportPage,
  type ReviewReportState,
  type ReviewReportsAdminApi,
  reviewProofPath,
  reviewReportLimits,
  reviewReportReasons,
} from "../../lib/reviews";
import table from "../admin/admin-table.module.css";
import investor from "../admin/investor-applications.module.css";
import { useI18n } from "../i18n/LocaleProvider";
import { moderationErrorText } from "../moderation/errors";
import styles from "../moderation/moderation.module.css";
import { SendInspector } from "../moderation/SendInspector";
import { rowStyles, ScreenBar } from "../ui/Rows";
import { Sheet } from "../ui/Sheet";

const authorKinds = {
  member: msg("član"),
  "guest-confirmed": msg("gost, email potvrđen"),
  "guest-unconfirmed": msg("gost, čeka potvrdu emaila"),
} as const;
const resolvedLabels = {
  removed: msg("Uklonjena"),
  kept: msg("Ostavljena"),
} as const;
const inspectionLabels = {
  assigned: msg("Inspektor poslan · čeka nalaz"),
  reported: msg("Nalaz inspektora stigao"),
  warned: msg("Opomena data"),
  closed: msg("Zatvoreno bez opomene"),
  cancelled: msg("Otkazano"),
} as const;

type Decision = { item: ReviewReportItem; kind: "remove" | "keep" };

/**
 * Recenzije, screen 4 ("Prijavljene recenzije"): the reviews owners reported as false. The
 * administration reads the review, the owner's reason and attachment, and removes the review
 * (with a reason its author reads), keeps it, or sends an inspector unannounced when the review
 * reveals a rule breach. The server decides every step again; this screen asks and shows.
 */
export function ReviewReports({
  initial,
  api: provided,
}: {
  initial: ReviewReportPage;
  api?: ReviewReportsAdminApi;
}) {
  const { t, locale } = useI18n();
  const api = useMemo(() => provided ?? createReviewReportsAdminApi(), [provided]);
  const [state, setState] = useState<ReviewReportState>(initial.state);
  const [page, setPage] = useState(initial.page);
  const [data, setData] = useState<ReviewReportPage>(initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [evidence, setEvidence] = useState<ReviewReportItem | null>(null);
  const [deciding, setDeciding] = useState<Decision | null>(null);
  const [inspecting, setInspecting] = useState<ReviewReportItem | null>(null);
  const operator = data.operatorId;
  const first = useRef(true);

  const load = useCallback(
    async (next: ReviewReportState, nextPage: number) => {
      setLoading(true);
      try {
        setData(await api.list(next, nextPage));
        setError("");
      } catch (failure) {
        setError(moderationErrorText(failure));
      } finally {
        setLoading(false);
      }
    },
    [api],
  );
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    void load(state, page);
  }, [load, state, page]);

  const date = (value: string) => localDate(value, locale);
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen} data-design="review-reports">
      <ScreenBar
        title={t("Prijavljene recenzije")}
        backHref={adminSectionPath("rules")}
        backLabel={t("Prijave i pravila")}
      />
      <div className={styles.tabs}>
        <button
          type="button"
          aria-pressed={state === "open"}
          onClick={() => {
            setState("open");
            setPage(0);
          }}
        >
          {t("Otvorene · {count}", { count: data.openCount })}
        </button>
        <button
          type="button"
          aria-pressed={state === "resolved"}
          onClick={() => {
            setState("resolved");
            setPage(0);
          }}
        >
          {t("Riješene")}
        </button>
      </div>
      {error && (
        <p className={investor.notice} data-bad="" role="alert">
          {t(error)}
        </p>
      )}
      {notice && (
        <p className={investor.notice} role="status">
          {t(notice)}
        </p>
      )}
      {/* As drawn on "Računar": one table, the decision at the end of each row. */}
      <ul className={`${table.box} ${table.inset}`} aria-busy={loading}>
        <li className={`${table.tr} ${table.th}`} aria-hidden="true">
          <span className={table.c}>{t("Recenzija")}</span>
          <span className={`${table.c} ${table.wide}`}>{t("Djelatnost")}</span>
          <span className={`${table.c} ${table.wide}`}>{t("Razlog")}</span>
          <span className={table.end} />
        </li>
        {data.items.map((item) => (
          <li key={item.id} className={table.tr}>
            <span className={table.c}>
              <b dir="auto">
                „<bdi>{item.text}</bdi>”
              </b>
              <small dir="auto">
                <bdi>{item.authorName}</bdi> · {t(authorKinds[item.authorKind])}
                {item.withProof && ` · ${t("uz dokaz")}`} ·{" "}
                <span role="img" aria-label={t("{value} od 5", { value: item.rating })}>
                  {"★".repeat(item.rating)}
                  <span aria-hidden="true">{"☆".repeat(5 - item.rating)}</span>
                </span>
              </small>
            </span>
            <span className={`${table.c} ${table.wide}`}>
              <Link href={`/djelatnosti/${item.businessId}`} prefetch={false} dir="auto">
                {item.businessTitle}
              </Link>
              <small>
                {date(item.createdAt)}
                {item.city && (
                  <>
                    {" · "}
                    <bdi>{item.city}</bdi>
                  </>
                )}
                {item.inspection && (
                  <>
                    {" · "}
                    {t(inspectionLabels[item.inspection.status])}
                    {item.inspection.finding && ` · ${t(findingKinds[item.inspection.finding])}`}
                    {item.inspection.visitedOn && ` · ${date(item.inspection.visitedOn)}`}
                  </>
                )}
              </small>
            </span>
            <span className={`${table.c} ${table.wide}`}>
              <span>
                <span className={table.chip} data-tone="danger">
                  {t(reviewReportReasons[item.reason])}
                </span>
              </span>
              <small dir="auto">
                <bdi>{item.explanation}</bdi>
                {item.images > 0 && ` · ${t("{count} prilog", { count: item.images })}`}
              </small>
              {(item.status === "removed" || item.status === "kept") && (
                <small dir="auto">
                  <span
                    className={styles.pill}
                    data-kind={item.status === "removed" ? "bad" : "ok"}
                  >
                    {t(resolvedLabels[item.status])}
                  </span>
                  {item.decisionNote &&
                    ` ${
                      item.status === "removed"
                        ? t("Razlog: {reason}", { reason: item.decisionNote })
                        : item.decisionNote
                    }`}
                </small>
              )}
            </span>
            <span className={`${styles.actions} ${table.end}`}>
              {(item.hasProof || item.images > 0) && (
                <button type="button" className={styles.button} onClick={() => setEvidence(item)}>
                  {t("Dokazi")}
                </button>
              )}
              {(item.status === "open" || item.status === "inspecting") && (
                <>
                  <button
                    type="button"
                    className={styles.button}
                    disabled={loading}
                    onClick={() => setDeciding({ item, kind: "keep" })}
                  >
                    {t("Ostavi")}
                  </button>
                  <button
                    type="button"
                    className={styles.button}
                    data-kind="danger"
                    disabled={loading}
                    onClick={() => setDeciding({ item, kind: "remove" })}
                  >
                    {t("Ukloni")}
                  </button>
                </>
              )}
              {item.status === "open" && (
                <button
                  type="button"
                  className={styles.button}
                  data-kind="main"
                  disabled={loading}
                  onClick={() => setInspecting(item)}
                >
                  {t("Pošalji inspektora")}
                </button>
              )}
            </span>
          </li>
        ))}
        {!data.items.length && !loading && (
          <li className={table.empty}>
            {state === "open" ? t("Nema prijavljenih recenzija.") : t("Još ništa nije riješeno.")}
          </li>
        )}
      </ul>
      {(page > 0 || data.hasMore) && (
        <nav className={investor.pages} aria-label={t("Stranice")}>
          {page > 0 && (
            <button type="button" className={styles.button} onClick={() => setPage(page - 1)}>
              {t("Prethodna")}
            </button>
          )}
          {data.hasMore && (
            <button type="button" className={styles.button} onClick={() => setPage(page + 1)}>
              {t("Sljedeća")}
            </button>
          )}
        </nav>
      )}
      <p className={styles.note}>
        {t(
          "Uklonjena recenzija dobija razlog koji autor vidi. Ako recenzija otkrije kršenje pravila, ide nenajavljena inspekcija.",
        )}
      </p>
      <Sheet
        open={evidence !== null}
        onClose={() => setEvidence(null)}
        title={t("Dokazi")}
        closeLabel={t("Zatvori")}
      >
        {evidence && (
          // The review's own proof beside the owner's attachment, where Ukloni or Ostavi is decided.
          <div className={styles.gallery}>
            {evidence.hasProof && (
              <figure className={styles.evidence}>
                {/* biome-ignore lint/performance/noImgElement: a private, uncached proof */}
                <img src={reviewProofPath(evidence.reviewId)} alt={t("Dokaz recenzije")} />
                <figcaption>{t("Dokaz recenzije")}</figcaption>
              </figure>
            )}
            {evidence.images > 0 && (
              <figure className={styles.evidence}>
                {/* biome-ignore lint/performance/noImgElement: a private, uncached attachment */}
                <img src={api.imagePath(evidence.id)} alt={t("Prilog vlasnika")} />
                <figcaption>{t("Prilog vlasnika")}</figcaption>
              </figure>
            )}
          </div>
        )}
      </Sheet>
      <DecisionSheet
        decision={deciding}
        api={api}
        operator={operator}
        onClose={() => setDeciding(null)}
        onDone={(done) => {
          setDeciding(null);
          setNotice(done);
          void load(state, page);
        }}
      />
      <SendInspector
        target={
          inspecting && {
            businessTitle: inspecting.businessTitle,
            city: inspecting.city,
            rule: "false_review",
            report: inspecting.explanation,
          }
        }
        onSend={(input) =>
          inspecting ? api.inspect(inspecting.id, input, operator) : Promise.resolve()
        }
        onClose={() => setInspecting(null)}
        onSent={() => {
          setInspecting(null);
          setNotice(msg("Inspektor je poslan. Dobija zadatak emailom."));
          void load(state, page);
        }}
      />
    </main>
  );
}

/**
 * "Ukloni": the reason the author of the review reads, required. "Ostavi": an optional note
 * for the administration. Both resolve the report.
 */
function DecisionSheet({
  decision,
  api,
  operator,
  onClose,
  onDone,
}: {
  decision: Decision | null;
  api: ReviewReportsAdminApi;
  operator: string;
  onClose: () => void;
  onDone: (notice: string) => void;
}) {
  const { t } = useI18n();
  const id = useId();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const reportId = decision?.item.id ?? null;
  const kind = decision?.kind ?? null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new report or action starts empty
  useEffect(() => {
    setText("");
    setError("");
    setBusy(false);
  }, [reportId, kind]);
  const [min, max] = reviewReportLimits.decision;
  const length = Array.from(text.trim()).length;
  const remove = kind === "remove";
  const ready =
    !busy &&
    (remove ? length >= min && length <= max : length === 0 || length >= min) &&
    length <= max;
  async function send() {
    if (!decision || !ready) return;
    setBusy(true);
    setError("");
    try {
      if (remove) {
        await api.remove(decision.item.id, text.trim(), operator);
        onDone(msg("Recenzija je uklonjena. Autor dobija razlog emailom."));
      } else {
        await api.keep(decision.item.id, length ? text.trim() : null, operator);
        onDone(msg("Recenzija ostaje objavljena."));
      }
    } catch (failure) {
      setError(moderationErrorText(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet
      open={decision !== null}
      onClose={onClose}
      title={remove ? t("Ukloni recenziju") : t("Ostavi recenziju")}
      closeLabel={t("Zatvori")}
    >
      {decision && (
        <form
          className={styles.sheetForm}
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <blockquote className={styles.quote}>
            <small>
              <bdi>{decision.item.businessTitle}</bdi> · <bdi>{decision.item.authorName}</bdi>
            </small>
            <p dir="auto">„{decision.item.text}”</p>
          </blockquote>
          <div className={styles.field}>
            <label htmlFor={`${id}-text`}>
              {remove ? t("Razlog koji autor vidi") : t("Napomena (nije obavezno)")}
            </label>
            <textarea
              id={`${id}-text`}
              rows={3}
              maxLength={max * 2}
              value={text}
              disabled={busy}
              onChange={(event) => setText(event.target.value)}
            />
            {remove && <small>{t("Autor dobija ovaj razlog emailom.")}</small>}
          </div>
          {error && (
            <p className={styles.alert} role="alert">
              {t(error)}
            </p>
          )}
          <button
            type="submit"
            className={`${styles.button} ${styles.wide}`}
            data-kind={remove ? "strong-danger" : "main"}
            disabled={!ready}
          >
            {busy ? t("Šaljem…") : remove ? t("Ukloni recenziju") : t("Ostavi recenziju")}
          </button>
        </form>
      )}
    </Sheet>
  );
}
