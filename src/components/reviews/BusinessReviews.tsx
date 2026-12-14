"use client";
import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { authReturnLinks } from "../../lib/auth-return";
import { IS_PLAY_EDITION } from "../../lib/distribution";
import { filePickerClosed, filePickerOpen, watchFilePicker } from "../../lib/file-picker";
import { msg, type Translate } from "../../lib/i18n/translate";
import { localNumber } from "../../lib/number-format";
import {
  createReviewReportsApi,
  createReviewsApi,
  type OwnReviewState,
  type PublicReview,
  type ReviewPage,
  type ReviewReportStatus,
  type ReviewReportsApi,
  type ReviewSaveInput,
  type ReviewsApi,
  ReviewsClientError,
  type ReviewVersionInput,
  readVisitDate,
  reviewTextLength,
  reviewTextMin,
  reviewToday,
} from "../../lib/reviews";
import { reportUrl } from "../../lib/support-requests";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { CommunityRulesPrompt } from "../support/CommunityRulesPrompt";
import { ScreenLayer, screenLayerStyles } from "../ui/ScreenLayer";
import { useHistoryLayer } from "../ui/useHistoryLayer";
import styles from "./business-reviews.module.css";
import { GuestReviewForm } from "./GuestReviewForm";
import look from "./public-reviews.module.css";
import { type ReviewFieldErrors, ReviewFields, visitDayLabel } from "./ReviewFields";
import { ReviewReply } from "./ReviewReply";
import { ReviewReportSheet } from "./ReviewReportSheet";
import {
  ReviewAuthor,
  ReviewCard,
  ReviewOverall,
  ReviewRating,
  reviewCountText,
} from "./ReviewViews";

type Pending =
  | { action: "save"; input: ReviewSaveInput }
  | { action: "withdraw"; input: ReviewVersionInput };
type PrivateDraft = {
  accountId: string;
  businessId: string;
  version: number;
  text: string;
  rating: number;
  visitDate: string;
};
const empty: ReviewPage = { items: [], page: 1, hasMore: false, summary: { count: 0, sum: 0 } };
/** How many reviews the business page shows as cards; the rest are behind "Prikaži sve recenzije". */
const cardLimit = 6;
function reason(error: unknown) {
  if (error instanceof ReviewsClientError) {
    if (error.code === "VERSION_CONFLICT") return msg("Recenzija je izmijenjena. Osvježi prikaz.");
    if (error.code === "ACCOUNT_IDENTITY_CHANGED")
      return msg("Nalog je promijenjen. Osvježi prikaz.");
    if (error.code === "REVIEW_HIDDEN") return msg("Recenziju provjerava administracija.");
    if (error.code === "REVIEW_TOO_SHORT") return msg("Upiši opis.");
    if (error.code === "VISIT_DATE_INVALID") return msg("Upiši datum posjete, najkasnije danas.");
    if (error.status === 401) return msg("Prijavi se ponovo.");
    if (error.status === 403) return msg("Ova radnja nije dostupna tvom nalogu.");
  }
  return msg("Recenzije trenutno nisu dostupne. Pokušaj ponovo.");
}
/**
 * The visit day a form starts with: a new review starts on today, as the prototype preselects
 * Danas; a stored review keeps its own day, and an older one without a day stays without one.
 */
function startDay(review: OwnReviewState["review"] | undefined): string {
  return review ? (review.visitDate ?? "") : reviewToday();
}
let translateError: Translate = (text) => text;
const message = (error: unknown) => translateError(reason(error));
export function BusinessReviews({
  businessId,
  api: provided,
  reportsApi: providedReports,
}: {
  businessId: string;
  api?: ReviewsApi;
  /** The owner's reports of reviews on his business (Recenzije, screen 3). */
  reportsApi?: ReviewReportsApi;
}) {
  const { t, locale } = useI18n();
  translateError = t;
  const reportsApi = useMemo(() => providedReports ?? createReviewReportsApi(), [providedReports]),
    api = useMemo(() => provided ?? createReviewsApi(), [provided]),
    [page, setPage] = useState<ReviewPage>(empty),
    [own, setOwn] = useState<OwnReviewState | null>(null),
    [rating, setRating] = useState(5),
    [text, setText] = useState(""),
    [visitDate, setVisitDate] = useState(""),
    [proof, setProof] = useState<File | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [pending, setPending] = useState<Pending | null>(null),
    // A first review is read back once before it is published (prototype v5, Potvrdi recenziju).
    [confirming, setConfirming] = useState(false),
    [fieldErrors, setFieldErrors] = useState<ReviewFieldErrors>({}),
    // No account is signed in: the guest form shows. It is kept while a returning window checks
    // again, so a guest's unsent text is not lost (a guest has no private data to hide).
    [anonymous, setAnonymous] = useState(false),
    [ready, setReady] = useState(false),
    // The owner's answers, by review; read beside the reviews and never blocking them.
    [replies, setReplies] = useState<Record<string, string>>({});
  useEffect(() => {
    let live = true;
    fetch(`/api/review-replies/businesses/${businessId}`, { credentials: "same-origin" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { replies?: { reviewId: string; text: string }[] } | null) => {
        if (live && data?.replies)
          setReplies(Object.fromEntries(data.replies.map((row) => [row.reviewId, row.text])));
      })
      .catch(() => null);
    return () => {
      live = false;
    };
  }, [businessId]);
  const firstReview = Boolean(own?.canReview && !(own.review && !own.review.withdrawn));
  // The owner of this business reports a review as false; his reports by review, for this
  // account only. Another account or a signed-out window never sees them.
  const ownerAccount = own && !own.canReview ? own.accountId : null,
    [reports, setReports] = useState<{
      accountId: string;
      byReview: Record<string, ReviewReportStatus>;
    } | null>(null),
    [reporting, setReporting] = useState<PublicReview | null>(null);
  useEffect(() => {
    setReports(null);
    setReporting(null);
    if (!ownerAccount) return;
    let live = true;
    reportsApi
      .own(businessId)
      .then((state) => {
        if (live && state.accountId === ownerAccount)
          setReports({
            accountId: state.accountId,
            byReview: Object.fromEntries(state.items.map((item) => [item.reviewId, item.status])),
          });
      })
      .catch(() => null);
    return () => {
      live = false;
    };
  }, [reportsApi, businessId, ownerAccount]);
  const ownerReports = reports && reports.accountId === ownerAccount ? reports.byReview : null;
  // Every review on a screen of its own, a step in the history: the phone's back closes it.
  const [all, showAll, hideAll] = useHistoryLayer("ahiReviews", (value) =>
      value &&
      typeof value === "object" &&
      (value as { businessId?: unknown }).businessId === businessId
        ? { businessId }
        : null,
    ),
    // The list is drawn once the screen has been opened, and stays while it goes away.
    [allSeen, setAllSeen] = useState(false);
  useEffect(() => {
    if (all) setAllSeen(true);
  }, [all]);
  const labelId = useId(),
    formHeading = useRef<HTMLHeadingElement>(null),
    current = useRef(businessId),
    generation = useRef(0),
    inFlight = useRef<symbol | null>(null),
    writing = useRef<symbol | null>(null),
    stashedDraft = useRef<PrivateDraft | null>(null),
    privateState = useRef({ own, text, rating, visitDate, pending });
  current.current = businessId;
  privateState.current = { own, text, rating, visitDate, pending };
  useEffect(() => {
    let active = true;
    const run = ++generation.current;
    inFlight.current = null;
    writing.current = null;
    stashedDraft.current = null;
    setPage(empty);
    setOwn(null);
    setText("");
    setRating(5);
    setVisitDate("");
    setProof(null);
    setPending(null);
    setConfirming(false);
    setFieldErrors({});
    setBusy(false);
    setError("");
    setNotice("");
    setReady(false);
    setAnonymous(false);
    // Public content is independent of the actor-bound private request.
    void api
      .list(businessId)
      .then((list) => {
        if (active) {
          setPage(list);
          setReady(true);
        }
      })
      .catch((error) => {
        if (active) setError(message(error));
      });
    void api
      .own(businessId)
      .then((state) => {
        if (active && run === generation.current) {
          setAnonymous(false);
          setOwn(state);
          setRating(state.review?.rating ?? 5);
          setText(state.review?.text ?? "");
          setVisitDate(startDay(state.review));
        }
      })
      .catch((error) => {
        if (!active || run !== generation.current) return;
        if (error instanceof ReviewsClientError && (error.status === 401 || error.status === 403))
          setAnonymous(true);
        else setError(message(error));
      });
    return () => {
      active = false;
      generation.current++;
    };
  }, [api, businessId]);
  useEffect(() => {
    let active = true;
    function conceal() {
      const state = privateState.current;
      if (writing.current || state.pending) stashedDraft.current = null;
      else if (state.own) {
        const stored = state.own.review;
        stashedDraft.current =
          state.text !== (stored?.text ?? "") ||
          state.rating !== (stored?.rating ?? 5) ||
          state.visitDate !== startDay(stored)
            ? {
                accountId: state.own.accountId,
                businessId,
                version: stored?.version ?? 0,
                text: state.text,
                rating: state.rating,
                visitDate: state.visitDate,
              }
            : null;
      }
      const run = ++generation.current;
      inFlight.current = null;
      writing.current = null;
      // Native lifecycle events must remove the previous account's private DOM before paint.
      flushSync(() => {
        setOwn(null);
        setText("");
        setRating(5);
        setVisitDate("");
        setProof(null);
        setPending(null);
        setConfirming(false);
        setFieldErrors({});
        setBusy(false);
        setError("");
        setNotice("");
      });
      return run;
    }
    function revalidate() {
      const run = conceal();
      if (document.visibilityState === "hidden") return;
      const token = Symbol();
      inFlight.current = token;
      // Keep public rows visible while checking for changes made during inactivity.
      void api
        .list(businessId)
        .then((list) => {
          if (!active || current.current !== businessId || generation.current !== run) return;
          setPage(list);
          setReady(true);
        })
        .catch(() => {
          // A failed background read does not discard the last public result.
        });
      void api
        .own(businessId)
        .then((state) => {
          if (!active || current.current !== businessId || generation.current !== run) return;
          const draft = stashedDraft.current;
          stashedDraft.current = null;
          setAnonymous(false);
          setOwn(state);
          if (
            draft &&
            draft.accountId === state.accountId &&
            draft.businessId === businessId &&
            draft.version === (state.review?.version ?? 0) &&
            state.canReview &&
            !state.review?.hidden
          ) {
            setText(draft.text);
            setRating(draft.rating);
            setVisitDate(draft.visitDate);
          } else {
            setText(state.review?.text ?? "");
            setRating(state.review?.rating ?? 5);
            setVisitDate(startDay(state.review));
          }
        })
        .catch((error) => {
          if (!active || current.current !== businessId || generation.current !== run) return;
          if (
            error instanceof ReviewsClientError &&
            (error.status === 401 || error.status === 403)
          ) {
            stashedDraft.current = null;
            setAnonymous(true);
          } else setError(message(error));
        })
        .finally(() => {
          if (inFlight.current === token) inFlight.current = null;
        });
    }
    // The receipt photo's picker (and on a phone the camera) hides the page without leaving it:
    // the form keeps its photo and text. Leaving the page (pagehide) still conceals.
    // The photo may arrive before or after the page is shown again, so a page hidden for the
    // picker is not checked again on its return (that check starts with a reset).
    let keptForPicker = false;
    const visibility = () => {
      if (document.visibilityState === "hidden") {
        if (filePickerOpen()) keptForPicker = true;
        else conceal();
      } else if (keptForPicker) {
        keptForPicker = false;
        filePickerClosed();
      } else revalidate();
    };
    watchFilePicker();
    window.addEventListener("pagehide", conceal);
    window.addEventListener("pageshow", revalidate);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      active = false;
      window.removeEventListener("pagehide", conceal);
      window.removeEventListener("pageshow", revalidate);
      document.removeEventListener("visibilitychange", visibility);
      stashedDraft.current = null;
    };
  }, [api, businessId]);
  async function refresh() {
    if (inFlight.current) return;
    const token = Symbol();
    inFlight.current = token;
    const run = ++generation.current;
    setBusy(true);
    setError("");
    try {
      const [list, state] = await Promise.all([
        api.list(businessId),
        api.own(businessId).catch((error) => {
          if (error instanceof ReviewsClientError && (error.status === 401 || error.status === 403))
            return null;
          throw error;
        }),
      ]);
      if (current.current !== businessId || generation.current !== run) return;
      setPage(list);
      setOwn(state);
      setAnonymous(state === null);
      setText(state?.review?.text ?? "");
      setRating(state?.review?.rating ?? 5);
      setVisitDate(startDay(state?.review));
      setProof(null);
      setPending(null);
      setConfirming(false);
      stashedDraft.current = null;
      setReady(true);
    } catch (error) {
      if (current.current === businessId && generation.current === run) setError(message(error));
    } finally {
      if (inFlight.current === token) inFlight.current = null;
      if (current.current === businessId && generation.current === run) setBusy(false);
    }
  }
  async function submit(action: "save" | "withdraw") {
    if (inFlight.current || busy || !own) return;
    const token = Symbol();
    inFlight.current = token;
    writing.current = token;
    const accountId = own.accountId;
    const command =
      pending ??
      (action === "save"
        ? {
            action,
            input: {
              rating,
              text: text.trim(),
              visitDate,
              expectedVersion: own.review?.version ?? 0,
              idempotencyKey: crypto.randomUUID(),
            },
          }
        : {
            action,
            input: {
              expectedVersion: own.review?.version ?? 0,
              idempotencyKey: crypto.randomUUID(),
            },
          });
    const run = generation.current;
    setPending(command);
    setBusy(true);
    setError("");
    setNotice("");
    let proofFailed = false;
    let stored: Awaited<ReturnType<ReviewsApi["save"]>>;
    try {
      if (command.action === "save") {
        stored = await api.save(businessId, command.input, accountId);
        // The proof goes after the review is stored; a failed upload keeps the review.
        if (proof)
          try {
            await api.proof(proof, { reviewId: stored.id });
          } catch {
            proofFailed = true;
          }
      } else stored = await api.withdraw(businessId, command.input, accountId);
    } catch (error) {
      if (current.current === businessId && generation.current === run) {
        setError(message(error));
        if (error instanceof ReviewsClientError && error.status < 500) {
          setPending(null);
          if (
            error.status === 401 ||
            error.status === 403 ||
            error.code === "ACCOUNT_IDENTITY_CHANGED"
          ) {
            setOwn(null);
            setText("");
          }
        }
      }
      if (writing.current === token) writing.current = null;
      if (inFlight.current === token) inFlight.current = null;
      if (current.current === businessId && generation.current === run) setBusy(false);
      return;
    }
    // The review is stored from here on: whatever the reload below does, the person is told so
    // and the form never offers to send it again (a failed reload once read as a failed save).
    if (writing.current === token) writing.current = null;
    if (current.current !== businessId || generation.current !== run) {
      if (inFlight.current === token) inFlight.current = null;
      return;
    }
    const savedInput = command.action === "save" ? command.input : null;
    setPending(null);
    setProof(null);
    setConfirming(false);
    setOwn((state) =>
      state && state.accountId === accountId
        ? {
            ...state,
            review: savedInput
              ? {
                  id: stored.id,
                  rating: savedInput.rating,
                  text: savedInput.text,
                  visitDate: savedInput.visitDate || null,
                  withdrawn: false,
                  hidden: false,
                  version: stored.version,
                  hiddenReason: null,
                  proof: state.review?.proof ?? (proof && !proofFailed ? "pending" : null),
                }
              : state.review && { ...state.review, withdrawn: true, version: stored.version },
          }
        : state,
    );
    setNotice(
      command.action === "save" ? t("Recenzija je sačuvana.") : t("Recenzija je povučena."),
    );
    if (proofFailed) setError(t("Recenzija je sačuvana, ali dokaz nije sačuvan."));
    try {
      const [list, state] = await Promise.all([api.list(businessId), api.own(businessId)]);
      if (current.current !== businessId || generation.current !== run) return;
      if (state.accountId !== accountId) {
        setError(message(new ReviewsClientError("ACCOUNT_IDENTITY_CHANGED", 401)));
        setOwn(null);
        setText("");
        return;
      }
      setPage(list);
      setOwn(state);
      setText(state.review?.text ?? "");
      setRating(state.review?.rating ?? 5);
      setVisitDate(startDay(state.review));
    } catch {
      // Only the new view is missing; the review itself is stored.
      if (current.current === businessId && generation.current === run)
        setNotice(
          command.action === "save"
            ? t("Recenzija je sačuvana. Osvježi za novi prikaz.")
            : t("Recenzija je povučena. Osvježi za novi prikaz."),
        );
    } finally {
      if (inFlight.current === token) inFlight.current = null;
      if (current.current === businessId && generation.current === run) setBusy(false);
    }
  }
  async function more() {
    if (inFlight.current || busy) return;
    const token = Symbol();
    inFlight.current = token;
    const run = generation.current;
    setBusy(true);
    setError("");
    try {
      const next = await api.list(businessId, page.page + 1);
      if (current.current !== businessId || generation.current !== run) return;
      setPage((previous) => ({
        ...next,
        items: [
          ...previous.items,
          ...next.items.filter((item) => !previous.items.some((old) => old.id === item.id)),
        ],
      }));
    } catch (error) {
      if (current.current === businessId && generation.current === run) setError(message(error));
    } finally {
      if (inFlight.current === token) inFlight.current = null;
      if (current.current === businessId && generation.current === run) setBusy(false);
    }
  }
  const allHeading = `${labelId}-all`;
  return (
    <section className={look.section} aria-labelledby={labelId} id="recenzije">
      <header className={look.heading}>
        <div>
          <h2 id={labelId}>{t("Recenzije")}</h2>
          {page.summary.count > 0 && (
            <p className={look.score}>
              <Icon name="star" aria-hidden="true" />
              <strong>
                {localNumber(locale, page.summary.sum / page.summary.count, {
                  minimumFractionDigits: 1,
                  maximumFractionDigits: 1,
                })}
              </strong>
              <span>· {reviewCountText(t, page.summary.count)}</span>
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={busy}
          className={look.refresh}
          aria-label={t("Osvježi recenzije")}
        >
          <Icon name="refresh" />
        </button>
      </header>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className={styles.notice}>
          {notice}
        </p>
      )}
      {ready && page.items.length === 0 && <p className={look.empty}>{t("Još nema recenzija.")}</p>}
      {/* A few reviews as cards and a button for all of them (prototype v5, .recenzije-niz). */}
      {page.items.length > 0 && (
        <>
          <ul className={look.cards}>
            {page.items.slice(0, cardLimit).map((review) => (
              <li key={review.id}>
                <ReviewCard review={review} />
              </li>
            ))}
          </ul>
          <button
            type="button"
            className={`button button-block ${look.showAll}`}
            aria-haspopup="dialog"
            onClick={() => showAll({ businessId })}
          >
            {t("Prikaži sve recenzije ({n})", { n: page.summary.count })}
          </button>
          <p className={look.hint}>
            {t(
              "Svaka recenzija ima ime, datum posjete i opis. „Uz dokaz” znači da je administracija vidjela račun ili sliku.",
            )}
          </p>
        </>
      )}
      <ScreenLayer open={all !== null} onClose={hideAll} look="modal" labelledBy={allHeading}>
        <header className={`${screenLayerStyles.bar} ${look.allBar}`}>
          <button
            type="button"
            className={`${screenLayerStyles.round} ${look.allBack}`}
            aria-label={t("Nazad")}
            onClick={hideAll}
          >
            <Icon name="chevron" className={screenLayerStyles.backIcon} />
          </button>
          <h2 id={allHeading}>{t("Recenzije")}</h2>
          <button
            type="button"
            className={`${screenLayerStyles.round} ${look.allClose}`}
            aria-label={t("Zatvori")}
            onClick={hideAll}
          >
            <Icon name="close" />
          </button>
        </header>
        {allSeen && (
          <div className={look.all}>
            <ReviewOverall summary={page.summary} stars={page.stars} />
            <div className={look.entries}>
              {/* What an answer or a report on this screen led to is said on this screen. */}
              {error && (
                <p role="alert" className={styles.error}>
                  {error}
                </p>
              )}
              {notice && (
                <p role="status" className={styles.notice}>
                  {notice}
                </p>
              )}
              <div className={look.list} data-stagger="">
                {page.items.map((review) => (
                  <article key={review.id} className={look.entry}>
                    <ReviewAuthor review={review} />
                    <div className={look.entryMeta}>
                      <ReviewRating rating={review.rating} />
                      {review.withProof && <span className={look.proof}>{t("Uz dokaz")}</span>}
                    </div>
                    <p dir="auto">{review.text}</p>
                    <ReviewReply
                      reviewId={review.id}
                      text={replies[review.id] ?? null}
                      accountId={own && !own.canReview ? own.accountId : null}
                      onSaved={(next) =>
                        setReplies((before) => {
                          const { [review.id]: _removed, ...rest } = before;
                          return next ? { ...rest, [review.id]: next } : rest;
                        })
                      }
                    />
                    {ownerAccount ? (
                      <OwnerReport
                        status={ownerReports?.[review.id] ?? null}
                        onReport={() => setReporting(review)}
                      />
                    ) : (
                      <Link className={look.report} href={reportUrl("review", review.id)}>
                        {t("Prijavi recenziju")}
                      </Link>
                    )}
                  </article>
                ))}
              </div>
              {page.hasMore && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void more()}
                  className={`button button-block ${look.showAll}`}
                >
                  {t("Prikaži još")}
                </button>
              )}
              <p className={look.hint}>
                {t(
                  "Svaka recenzija ima ime, datum posjete i opis. „Uz dokaz” znači da je administracija vidjela račun ili sliku.",
                )}
              </p>
            </div>
          </div>
        )}
      </ScreenLayer>
      {ownerAccount && (
        <ReviewReportSheet
          review={reporting}
          accountId={ownerAccount}
          api={reportsApi}
          onClose={() => setReporting(null)}
          onSent={(reviewId, sent) => {
            setReporting(null);
            setNotice(t(sent));
            setReports((before) =>
              before && before.accountId === ownerAccount
                ? { ...before, byReview: { ...before.byReview, [reviewId]: "open" } }
                : { accountId: ownerAccount, byReview: { [reviewId]: "open" } },
            );
          }}
        />
      )}
      {ready && anonymous && !own && (
        <>
          <Link
            href={authReturnLinks(`/djelatnosti/${businessId}#recenzije`).login}
            className={styles.signin}
          >
            {t("Prijavi se za recenziju")}
          </Link>
          {/* A guest writes without an account; the Play edition asks for an account and its
              accepted community rules before anything is published. */}
          {!IS_PLAY_EDITION && <GuestReviewForm businessId={businessId} api={api} />}
        </>
      )}
      {own && (own.canReview || (own.review && !own.review.withdrawn)) && (
        <>
          {IS_PLAY_EDITION && own.canReview && (
            <CommunityRulesPrompt key={own.accountId} actor={own.accountId} />
          )}
          <form
            className={styles.form}
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              if (!pending) {
                // The button is never dead: a missing field is named under that field.
                const errors: ReviewFieldErrors = {};
                if (reviewTextLength(text) < reviewTextMin) errors.text = t("Upiši opis.");
                if (!readVisitDate(visitDate))
                  errors.visitDate = t("Upiši datum posjete, najkasnije danas.");
                setFieldErrors(errors);
                if (errors.visitDate || errors.text) {
                  document
                    .getElementById(errors.visitDate ? `${labelId}-day` : `${labelId}-text`)
                    ?.focus();
                  return;
                }
                // A first review is read back once; a change to a published one is saved.
                if (firstReview && !confirming) {
                  setConfirming(true);
                  requestAnimationFrame(() => formHeading.current?.focus());
                  return;
                }
              }
              void submit(pending?.action ?? "save");
            }}
          >
            <h3 ref={formHeading} tabIndex={-1}>
              {own.review && !own.review.withdrawn
                ? t("Tvoja recenzija")
                : confirming
                  ? t("Potvrdi recenziju")
                  : t("Napiši recenziju")}
            </h3>
            {own.review?.hidden ? (
              // A removal by the administration is final and carries its reason.
              own.review.hiddenReason ? (
                <p dir="auto">
                  {t("Administracija je uklonila recenziju. Razlog: {reason}", {
                    reason: own.review.hiddenReason,
                  })}
                </p>
              ) : (
                <p>{t("Recenziju provjerava administracija.")}</p>
              )
            ) : own.canReview && confirming ? (
              <>
                <p className={styles.formNote}>
                  {t("Recenzija se objavljuje kad dodirneš dugme.")}
                </p>
                <div className={styles.summary}>
                  <span
                    className={styles.summaryStars}
                    role="img"
                    aria-label={t("{value} od 5", { value: rating })}
                  >
                    {[1, 2, 3, 4, 5].map((value) => (
                      <Icon key={value} name="star" aria-hidden="true" data-on={value <= rating} />
                    ))}
                  </span>
                  <span className={styles.summaryMeta}>
                    {t("Datum posjete")}: {visitDayLabel(visitDate, locale)}
                  </span>
                  <p dir="auto">{text.trim()}</p>
                </div>
                <p className={styles.nameNote}>
                  <Icon name="user" aria-hidden="true" />
                  <span>{t("Recenzija se objavljuje s tvojim imenom.")}</span>
                </p>
                <div className={styles.confirmActions}>
                  <button
                    type="button"
                    className="button-link"
                    // A send that may have arrived is retried as it was, never edited.
                    disabled={busy || pending !== null}
                    onClick={() => {
                      setConfirming(false);
                      requestAnimationFrame(() => formHeading.current?.focus());
                    }}
                  >
                    {t("Uredi")}
                  </button>
                  <button type="submit" disabled={busy} className="button button-primary">
                    {busy
                      ? t("Objavljujem…")
                      : pending
                        ? t("Pokušaj ponovo")
                        : t("Objavi recenziju")}
                  </button>
                </div>
              </>
            ) : own.canReview ? (
              <>
                <p className={styles.formNote}>{t("Recenzija se objavljuje s tvojim imenom.")}</p>
                <ReviewFields
                  id={labelId}
                  rating={rating}
                  onRating={setRating}
                  text={text}
                  onText={setText}
                  visitDate={visitDate}
                  onVisitDate={setVisitDate}
                  today={reviewToday()}
                  proof={proof}
                  onProof={own.review?.proof && own.review.proof !== "pending" ? null : setProof}
                  proofNote={
                    own.review?.proof && !proof ? t("Dokaz je poslan administraciji.") : undefined
                  }
                  disabled={busy || pending !== null}
                  errors={fieldErrors}
                />
                <button
                  type="submit"
                  disabled={busy}
                  className={firstReview && !pending ? "button button-ink" : styles.primary}
                >
                  {pending
                    ? t("Pokušaj ponovo")
                    : own.review && !own.review.withdrawn
                      ? t("Sačuvaj izmjene")
                      : t("Nastavi")}
                </button>
              </>
            ) : null}
            {own.review && !own.review.withdrawn && (
              <button
                type="button"
                disabled={busy || (pending !== null && pending.action !== "withdraw")}
                onClick={() => void submit("withdraw")}
                className={styles.secondary}
              >
                {t("Povuci recenziju")}
              </button>
            )}
          </form>
        </>
      )}
    </section>
  );
}

/**
 * The owner's way to report a review on his business: "Prijavi" until he did, then the state of
 * his report. A removed review is no longer listed; a kept one stays with the decision.
 */
function OwnerReport({
  status,
  onReport,
}: {
  status: ReviewReportStatus | null;
  onReport: () => void;
}) {
  const { t } = useI18n();
  if (status === "open" || status === "inspecting")
    return <span className={styles.pill}>{t("Prijava poslana")}</span>;
  if (status === "kept") return <span className={styles.pill}>{t("Recenzija ostaje")}</span>;
  return (
    <button type="button" className={styles.secondary} onClick={onReport}>
      {t("Prijavi")}
    </button>
  );
}
