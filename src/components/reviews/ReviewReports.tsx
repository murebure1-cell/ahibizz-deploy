"use client";

import { useMemo, useState } from "react";
import { adminBusinessPath } from "../../lib/admin-navigation";
import { accountDate } from "../../lib/display-date";
import { findingKinds } from "../../lib/moderation";
import {
  createReviewReportsAdminApi,
  type ReviewReportItem,
  type ReviewReportPage,
  reviewComplaints,
  reviewProofPath,
  reviewReportLimits,
} from "../../lib/reviews";
import { CaseHead, CaseWords, caseStyles } from "../admin/CaseCard";
import { CaseScreen } from "../admin/CaseScreen";
import { moderationErrorText } from "../moderation/errors";
import { SendInspector } from "../moderation/SendInspector";
import { panel } from "../ui/Panel";
import { Sheet } from "../ui/Sheet";

const api = createReviewReportsAdminApi();

const authorKinds = {
  member: "član",
  "guest-confirmed": "gost, email potvrđen",
  "guest-unconfirmed": "gost, čeka potvrdu emaila",
} as const;
const inspectionLabels = {
  assigned: "Inspektor je poslan, čeka se nalaz",
  reported: "Stigao je nalaz inspektora",
  warned: "Data je opomena",
  closed: "Zatvoreno bez opomene",
  cancelled: "Inspekcija je otkazana",
} as const;

/** Reviews that owners reported as false: every open one, and the decided ones with their reason. */
export function ReviewReports({ initial }: { initial: ReviewReportPage }) {
  return (
    <CaseScreen
      design="review-reports"
      initial={initial}
      read={api.list}
      labels={{ open: "Otvorene", resolved: "Riješene" }}
      empty="Nema prijavljenih recenzija."
      note="Uklonjena recenzija dobija razlog koji autor vidi. Ako recenzija otkrije kršenje pravila, ide nenajavljena inspekcija."
    >
      {(item, operatorId, onDone) => (
        <ReviewCase key={item.id} item={item} operatorId={operatorId} onDone={onDone} />
      )}
    </CaseScreen>
  );
}

/**
 * One reported review: what the owner says, the review itself and its proofs. The administration
 * removes it (with a reason its author reads), keeps it, or sends an inspector unannounced when
 * the review reveals a breach of the rules. The server decides every step again.
 */
export function ReviewCase({
  item,
  operatorId,
  onDone,
}: {
  item: ReviewReportItem;
  operatorId: string;
  onDone: (notice: string) => void;
}) {
  const [sheet, setSheet] = useState<"evidence" | "remove" | "keep" | "inspector" | null>(null);
  const close = () => setSheet(null);
  const target = useMemo(
    () =>
      sheet === "inspector"
        ? {
            businessTitle: item.businessTitle,
            city: item.city,
            rule: "false_review" as const,
            report: item.explanation,
          }
        : null,
    [sheet, item],
  );
  const undecided = item.status === "open" || item.status === "inspecting";
  return (
    <article className={panel.card}>
      <CaseHead
        title={`Recenzija: ${item.businessTitle}`}
        sub={["Prijava vlasnika", accountDate(item.createdAt), item.city]
          .filter(Boolean)
          .join(" · ")}
        href={adminBusinessPath(item.businessId)}
        link="Otvori djelatnost"
      />
      <CaseWords title={reviewComplaints[item.reason]}>{item.explanation}</CaseWords>
      <blockquote className={caseStyles.quote}>
        <p>
          <bdi>{item.authorName}</bdi>, {authorKinds[item.authorKind]} ·{" "}
          <span role="img" aria-label={`${item.rating} od 5`}>
            {"★".repeat(item.rating)}
            {"☆".repeat(5 - item.rating)}
          </span>
          {item.withProof && " · uz dokaz"}
        </p>
        <p dir="auto">{item.text}</p>
      </blockquote>
      {item.inspection && (
        <CaseWords title={inspectionLabels[item.inspection.status]}>
          {[
            item.inspection.finding && findingKinds[item.inspection.finding],
            item.inspection.visitedOn && `posjeta ${accountDate(item.inspection.visitedOn)}`,
          ]
            .filter(Boolean)
            .join(", ")}
        </CaseWords>
      )}
      {!undecided && (
        <CaseWords
          title={item.status === "removed" ? "Recenzija je uklonjena" : "Recenzija je ostavljena"}
        >
          {item.decisionNote}
        </CaseWords>
      )}
      {(undecided || item.hasProof || item.images > 0) && (
        <div className={caseStyles.actions}>
          {item.status === "open" && (
            <button type="button" className={panel.main} onClick={() => setSheet("inspector")}>
              Pošalji inspektora
            </button>
          )}
          {undecided && (
            <>
              <button type="button" className={panel.quiet} onClick={() => setSheet("keep")}>
                Ostavi
              </button>
              <button type="button" className={panel.danger} onClick={() => setSheet("remove")}>
                Ukloni
              </button>
            </>
          )}
          {(item.hasProof || item.images > 0) && (
            <button
              type="button"
              className={`${panel.quiet} ${caseStyles.end}`}
              onClick={() => setSheet("evidence")}
            >
              Dokazi
            </button>
          )}
        </div>
      )}
      <Sheet open={sheet === "evidence"} onClose={close} title="Dokazi" closeLabel="Zatvori">
        {sheet === "evidence" && (
          // The review's own proof beside the owner's attachment, where the decision is made.
          <>
            {item.hasProof && (
              <figure className={caseStyles.evidence}>
                {/* biome-ignore lint/performance/noImgElement: a private, uncached proof */}
                <img src={reviewProofPath(item.reviewId)} alt="Dokaz recenzije" />
                <figcaption>Dokaz recenzije</figcaption>
              </figure>
            )}
            {item.images > 0 && (
              <figure className={caseStyles.evidence}>
                {/* biome-ignore lint/performance/noImgElement: a private, uncached attachment */}
                <img src={api.imagePath(item.id)} alt="Prilog vlasnika" />
                <figcaption>Prilog vlasnika</figcaption>
              </figure>
            )}
          </>
        )}
      </Sheet>
      <Sheet
        open={sheet === "remove" || sheet === "keep"}
        onClose={close}
        title={sheet === "remove" ? "Ukloni recenziju" : "Ostavi recenziju"}
        closeLabel="Zatvori"
      >
        {(sheet === "remove" || sheet === "keep") && (
          <Decision
            key={sheet}
            item={item}
            remove={sheet === "remove"}
            operatorId={operatorId}
            onDone={(notice) => {
              close();
              onDone(notice);
            }}
          />
        )}
      </Sheet>
      <SendInspector
        target={target}
        onSend={(input) => api.inspect(item.id, input, operatorId)}
        onClose={close}
        onSent={() => {
          close();
          onDone("Inspektor je poslan. Zadatak stiže emailom.");
        }}
      />
    </article>
  );
}

/**
 * "Ukloni": the reason the author of the review reads, required. "Ostavi": a note for the
 * administration, which may stay empty. Both resolve the report.
 */
function Decision({
  item,
  remove,
  operatorId,
  onDone,
}: {
  item: ReviewReportItem;
  remove: boolean;
  operatorId: string;
  onDone: (notice: string) => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [min, max] = reviewReportLimits.decision;
  const words = text.trim();
  const length = Array.from(words).length;
  const ready = !busy && length <= max && (length >= min || (!remove && length === 0));
  async function send() {
    setBusy(true);
    setError("");
    try {
      if (remove) await api.remove(item.id, words, operatorId);
      else await api.keep(item.id, words || null, operatorId);
      onDone(
        remove
          ? "Recenzija je uklonjena. Autor dobija razlog emailom."
          : "Recenzija ostaje objavljena.",
      );
    } catch (failure) {
      setError(moderationErrorText(failure));
      setBusy(false);
    }
  }
  return (
    <form
      className={caseStyles.form}
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) void send();
      }}
    >
      <blockquote className={caseStyles.quote}>
        <p>
          <bdi>{item.authorName}</bdi> · <bdi>{item.businessTitle}</bdi>
        </p>
        <p dir="auto">{item.text}</p>
      </blockquote>
      <label className={caseStyles.answer}>
        <span>{remove ? "Razlog, autor ga dobija emailom" : "Napomena, nije obavezna"}</span>
        <textarea
          className={panel.input}
          rows={3}
          maxLength={max * 2}
          value={text}
          disabled={busy}
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      {error && (
        <p className={panel.error} role="alert">
          {error}
        </p>
      )}
      <button type="submit" className={remove ? panel.danger : panel.main} disabled={!ready}>
        {busy ? "Šaljem…" : remove ? "Ukloni recenziju" : "Ostavi recenziju"}
      </button>
    </form>
  );
}
